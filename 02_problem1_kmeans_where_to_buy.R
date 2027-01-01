# Capen - Problem 1: Where should a cafe buy its ingredients?
# K-means clustering of Penang shops by how expensive they are for each ingredient.

source("R/common.R")
library(cluster)
f <- file.path(data_dir, "penang_cafe_prices_clean.csv")
if (!file.exists(f)) stop("Run 01_eda_cafe_cost_index.R first")
d <- fread(f)[, date := as.Date(date)]

# ---- Preprocessing ----
# 1. Last 6 months only, so we compare current prices.
window_days <- 182
recent <- d[date > max(date) - window_days]

# 2. One price per shop and item: the median over the window.
shop_item <- recent[, .(price = median(price)), by = .(premise_code, short)]

# 3. Relative price = shop price / Penang median for that item.
#    1.10 means 10% more expensive than the typical Penang shop. This puts every
#    item on the same scale, so RM 22 Nescafe does not outweigh RM 3 flour.
shop_item[, rel := price / median(price), by = short]

# 4. Keep shops that sell at least 6 of the 9 items.
min_items <- 6
wide <- dcast(shop_item, premise_code ~ short, value.var = "rel")
feat_cols <- setdiff(names(wide), "premise_code")
wide[, n_items := rowSums(!is.na(.SD)), .SDcols = feat_cols]
cat("Shops with prices in the window:", nrow(wide), "| kept (>=", min_items, "items):",
    sum(wide$n_items >= min_items), "\n")
wide <- wide[n_items >= min_items]

# 5. Missing item: filled with the shop's own average relative price, because a
#    shop that is cheap on the items we see is likely cheap on the others.
#    Filling with 1.0 (Penang median) would pull every shop to the middle.
m <- as.matrix(wide[, ..feat_cols])
shop_avg <- rowMeans(m, na.rm = TRUE)
for (j in seq_len(ncol(m))) m[is.na(m[, j]), j] <- shop_avg[is.na(m[, j])]
cat("Cells filled:", sum(is.na(as.matrix(wide[, ..feat_cols]))), "of", length(m), "\n")

# No extra scaling: all columns are already ratios with the same unit.
# Standardising would blow up tiny differences in sugar, whose price is
# controlled by the government and barely moves.
print(round(apply(m, 2, sd), 3))

# ---- Choosing k: elbow (within-cluster SSE) and silhouette ----
ks <- 1:8
sse <- sapply(ks, function(k) kmeans(m, centers = k, nstart = 50, iter.max = 100)$tot.withinss)
sil <- sapply(ks, function(k) if (k == 1) NA else
  mean(silhouette(kmeans(m, centers = k, nstart = 50, iter.max = 100)$cluster, dist(m))[, 3]))
kchoice <- data.table(k = ks, sse = round(sse, 4), silhouette = round(sil, 3)); print(kchoice)
fwrite(kchoice, file.path(out_dir, "02_k_selection.csv"))

p <- ggplot(kchoice, aes(k, sse)) + geom_line(colour = col_main) + geom_point(colour = col_main, size = 2) +
  scale_x_continuous(breaks = ks) + labs(title = "Elbow method", x = "Number of clusters (k)", y = "Total within-cluster SSE")
ggsave(file.path(fig_dir, "02_elbow.png"), p, width = 6, height = 4, dpi = 150)
p <- ggplot(kchoice[k > 1], aes(k, silhouette)) + geom_line(colour = col_acc) + geom_point(colour = col_acc, size = 2) +
  scale_x_continuous(breaks = ks) + labs(title = "Average silhouette width", x = "Number of clusters (k)", y = "Silhouette")
ggsave(file.path(fig_dir, "02_silhouette.png"), p, width = 6, height = 4, dpi = 150)

# ---- Final model ----
k <- 3   # see README / report: elbow bend + three tiers a cafe owner can act on
km <- kmeans(m, centers = k, nstart = 50, iter.max = 100)
wide[, cluster := km$cluster]
wide[, price_index := round(rowMeans(m), 3)]

# name the clusters by their average price index: Budget < Mid-range < Premium
ord <- wide[, .(idx = mean(price_index)), by = cluster][order(idx)]
ord[, tier := c("Budget", "Mid-range", "Premium")[seq_len(.N)]]
# update join, not merge(): merge() re-sorts the rows by cluster, and then
# wide would no longer line up with the rows of the matrix m
wide[ord, tier := i.tier, on = "cluster"]
wide[, tier := factor(tier, levels = c("Budget", "Mid-range", "Premium"))]

shops <- unique(d[, .(premise_code, premise, premise_type, district)])
res <- merge(wide[, .(premise_code, tier, price_index, n_items)], shops, by = "premise_code")
setorder(res, price_index)
fwrite(res, file.path(out_dir, "02_shop_tiers.csv"))

# ---- Cluster profiles ----
centers <- as.data.table(km$centers)[, cluster := seq_len(k)]
centers <- merge(centers, ord[, .(cluster, tier)], by = "cluster")
prof <- res[, .(shops = .N, avg_price_index = round(mean(price_index), 3)), by = tier][order(tier)]
cat("\nCluster sizes and price level:\n"); print(prof)
cat("\nCluster centres (relative price per item):\n"); print(centers[order(tier)][, -"cluster"], digits = 3)
cat("\nShop type by tier:\n"); print(dcast(res, premise_type ~ tier, fun.aggregate = length))
cat("\nDistrict by tier:\n"); print(dcast(res, district ~ tier, fun.aggregate = length))
cat("\nTen cheapest shops:\n"); print(head(res[, .(premise, premise_type, district, price_index, tier)], 10))
fwrite(centers, file.path(out_dir, "02_cluster_centres.csv"))
fwrite(dcast(res, premise_type ~ tier, fun.aggregate = length), file.path(out_dir, "02_tier_by_shop_type.csv"))
fwrite(dcast(res, district ~ tier, fun.aggregate = length), file.path(out_dir, "02_tier_by_district.csv"))
cat(sprintf("\nBetween-cluster SS / total SS: %.1f%%\n", 100 * km$betweenss / km$totss))

# ---- Charts ----
long <- melt(centers, id.vars = c("cluster", "tier"), variable.name = "item", value.name = "rel")
p <- ggplot(long, aes(item, rel, fill = tier)) + geom_col(position = "dodge") +
  geom_hline(yintercept = 1, linetype = 2) + coord_flip() +
  scale_fill_manual(values = c(Budget = "#2a9d8f", `Mid-range` = col_main, Premium = col_acc)) +
  labs(title = "Cluster centres: price relative to the Penang median (1 = median)", x = NULL, y = "Relative price", fill = NULL)
ggsave(file.path(fig_dir, "02_cluster_centres.png"), p, width = 8, height = 5, dpi = 150)

pc <- prcomp(m)
pcd <- data.table(PC1 = pc$x[, 1], PC2 = pc$x[, 2], tier = wide$tier)
p <- ggplot(pcd, aes(PC1, PC2, colour = tier)) + geom_point(size = 2, alpha = .8) +
  scale_colour_manual(values = c(Budget = "#2a9d8f", `Mid-range` = col_main, Premium = col_acc)) +
  labs(title = "Shops on the first two principal components (for display only)",
       subtitle = sprintf("PC1 + PC2 explain %.0f%% of the variance", 100 * sum(summary(pc)$importance[2, 1:2])), colour = NULL)
ggsave(file.path(fig_dir, "02_clusters_pca.png"), p, width = 7, height = 5, dpi = 150)

p <- ggplot(res, aes(premise_type, fill = tier)) + geom_bar(position = "fill") + coord_flip() +
  scale_y_continuous(labels = percent) +
  scale_fill_manual(values = c(Budget = "#2a9d8f", `Mid-range` = col_main, Premium = col_acc)) +
  labs(title = "Share of each price tier by shop type", x = NULL, y = NULL, fill = NULL)
ggsave(file.path(fig_dir, "02_tier_by_shop_type.png"), p, width = 8, height = 4, dpi = 150)

# ---- Stability: do the tiers survive a different start or different shops? ----
# Adjusted Rand Index (ARI): agreement between two labellings of the same shops,
# corrected for chance. 1 = identical grouping, 0 = no better than random.
ari <- function(a, b) {
  tab <- table(a, b); n <- sum(tab); c2 <- function(x) sum(choose(x, 2))
  idx <- c2(tab); ea <- c2(rowSums(tab)); eb <- c2(colSums(tab))
  exp_idx <- ea * eb / choose(n, 2)
  (idx - exp_idx) / ((ea + eb) / 2 - exp_idx)
}
# tiers from centres: rank clusters by mean relative price (Budget < Mid < Premium)
tier_of <- function(cl, centers) rank(rowMeans(centers))[cl]
base_tier <- tier_of(km$cluster, km$centers)

# (a) Random starts: 100 seeds, one start each vs 50 starts each
seed_ari <- rbindlist(lapply(c(1, 50), function(ns) {
  data.table(nstart = ns, ari = sapply(1:100, function(sd) {
    set.seed(sd); k2 <- kmeans(m, centers = k, nstart = ns, iter.max = 100)
    ari(base_tier, tier_of(k2$cluster, k2$centers)) }))
}))
print(seed_ari[, .(runs = .N, mean_ari = round(mean(ari), 3), min_ari = round(min(ari), 3),
                   identical_runs = sum(ari > 0.999)), by = nstart])

# (b) Bootstrap: refit on 200 resamples of the shops, then give every shop the
# tier of its nearest bootstrap centre and compare with the full-data tiers.
set.seed(24)
boot <- sapply(1:200, function(b) {
  kb <- kmeans(m[sample(nrow(m), replace = TRUE), ], centers = k, nstart = 50, iter.max = 100)
  near <- apply(m, 1, function(x) which.min(colSums((t(kb$centers) - x)^2)))
  tier_of(near, kb$centers)
})
boot_ari <- apply(boot, 2, function(t) ari(base_tier, t))
wide[, tier_stability := round(rowMeans(boot == base_tier), 3)]
cat(sprintf("\nBootstrap ARI: mean %.3f, 5th percentile %.3f\n", mean(boot_ari), quantile(boot_ari, .05)))
stab_tier <- wide[, .(shops = .N, mean_stability = round(mean(tier_stability), 3),
                      share_above_90pct = round(mean(tier_stability >= .9), 3)), by = tier][order(tier)]
print(stab_tier)

# (c) Silhouette per tier for the final model: which tier is well separated?
sil3 <- silhouette(km$cluster, dist(m))
wide[, silhouette := round(sil3[, 3], 3)]
sil_tier <- wide[, .(mean_silhouette = round(mean(silhouette), 3), negative = sum(silhouette < 0)), by = tier][order(tier)]
print(sil_tier)

stab <- rbind(
  data.table(check = "Seeds, nstart = 1: mean ARI", value = round(mean(seed_ari[nstart == 1, ari]), 3)),
  data.table(check = "Seeds, nstart = 1: runs identical to final", value = seed_ari[nstart == 1, sum(ari > 0.999)]),
  data.table(check = "Seeds, nstart = 50: mean ARI", value = round(mean(seed_ari[nstart == 50, ari]), 3)),
  data.table(check = "Seeds, nstart = 50: runs identical to final", value = seed_ari[nstart == 50, sum(ari > 0.999)]),
  data.table(check = "Bootstrap (200): mean ARI", value = round(mean(boot_ari), 3)),
  data.table(check = "Bootstrap (200): 5th percentile ARI", value = round(quantile(boot_ari, .05), 3)),
  data.table(check = "Shops keeping their tier in >= 90% of bootstraps (%)", value = round(100 * mean(wide$tier_stability >= .9), 1)),
  data.table(check = "Average silhouette, k = 3", value = round(mean(sil3[, 3]), 3)))
print(stab); fwrite(stab, file.path(out_dir, "02_stability.csv"))
fwrite(merge(stab_tier, sil_tier, by = "tier"), file.path(out_dir, "02_stability_by_tier.csv"))
res <- merge(res, wide[, .(premise_code, tier_stability, silhouette)], by = "premise_code")
setorder(res, price_index); fwrite(res, file.path(out_dir, "02_shop_tiers.csv"))

p <- ggplot(wide, aes(tier_stability, fill = tier)) + geom_histogram(binwidth = .05, boundary = 1) +
  scale_fill_manual(values = c(Budget = "#2a9d8f", `Mid-range` = col_main, Premium = col_acc)) +
  scale_x_continuous(labels = percent) +
  labs(title = "How often each shop keeps its tier over 200 bootstrap refits",
       x = "Share of bootstraps with the same tier", y = "Shops", fill = NULL)
ggsave(file.path(fig_dir, "02_stability.png"), p, width = 7, height = 4, dpi = 150)

# ---- Sensitivity: does the grouping change with the item threshold? ----
# Refit with 5 and 7 minimum items and compare tiers on the shops both fits share.
sens <- rbindlist(lapply(c(5, 6, 7), function(mi) {
  w2 <- dcast(shop_item, premise_code ~ short, value.var = "rel")
  w2 <- w2[rowSums(!is.na(w2[, ..feat_cols])) >= mi]
  m2 <- as.matrix(w2[, ..feat_cols]); a2 <- rowMeans(m2, na.rm = TRUE)
  for (j in seq_len(ncol(m2))) m2[is.na(m2[, j]), j] <- a2[is.na(m2[, j])]
  set.seed(24); k2 <- kmeans(m2, centers = k, nstart = 50, iter.max = 100)
  t2 <- setNames(tier_of(k2$cluster, k2$centers), w2$premise_code)
  common <- intersect(names(t2), as.character(wide$premise_code))
  data.table(min_items = mi, shops = nrow(w2),
             ari_vs_final = round(ari(base_tier[match(common, wide$premise_code)], t2[common]), 3))
}))
print(sens); fwrite(sens, file.path(out_dir, "02_sensitivity_min_items.csv"))
cat("\nDone: figures/02_*, outputs/02_*\n")
