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
wide <- merge(wide, ord[, .(cluster, tier)], by = "cluster")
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

# ---- Sensitivity: does the result change with k or the item threshold? ----
sens <- rbindlist(lapply(c(5, 6, 7), function(mi) {
  keep <- rowSums(!is.na(as.matrix(dcast(shop_item, premise_code ~ short, value.var = "rel")[, ..feat_cols]))) >= mi
  data.table(min_items = mi, shops = sum(keep))
}))
print(sens); fwrite(sens, file.path(out_dir, "02_sensitivity_min_items.csv"))
cat("\nDone: figures/02_*, outputs/02_*\n")
