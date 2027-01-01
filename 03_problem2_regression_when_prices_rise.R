# Capen - Problem 2: When do cafe ingredient prices rise?
# Linear regression of log(price) on time trend per item, festival run-up
# periods, shop type and district.

source("R/common.R")
f <- file.path(data_dir, "penang_cafe_prices_clean.csv")
if (!file.exists(f)) stop("Run 01_eda_cafe_cost_index.R first")
d <- fread(f)[, date := as.Date(date)]

# ---- Features ----
# years since 1 Jan 2023: the yearly trend, allowed to differ per item
d[, years := as.numeric(date - as.Date("2023-01-01")) / 365.25]

# festival run-up: the N days before (and including) the first day of a festival
tag_festival <- function(dates, days_before) {
  out <- rep("None", length(dates))
  for (i in seq_len(nrow(festivals))) {
    hit <- dates >= festivals$date[i] - days_before & dates <= festivals$date[i]
    out[hit] <- festivals$festival[i]
  }
  factor(out, levels = c("None", "Chinese New Year", "Hari Raya Aidilfitri", "Deepavali"))
}
d[, festival := tag_festival(date, festive_days_before)]
d[, `:=`(short = factor(short), premise_type = relevel(factor(premise_type), "Pasar Mini"),
         district = relevel(factor(district), "Timur Laut"))]
print(d[, .N, by = festival])

# ---- Why log(price)? ----
# Items cost from RM 3 to RM 22. On the log scale a coefficient b means about
# (exp(b) - 1) * 100 % change, the same meaning for every item.
p <- ggplot(d, aes(log(price))) + geom_histogram(bins = 60, fill = col_main) +
  facet_wrap(~short, scales = "free") + labs(title = "log(price) per item", x = "log(price)", y = "Count")
ggsave(file.path(fig_dir, "03_log_price_hist.png"), p, width = 10, height = 6, dpi = 150)

# ---- Train / test split by time ----
# Train on 2023-2025, test on 2026: the model must predict a year it has not seen.
train <- d[year(date) <= 2025]; test <- d[year(date) == 2026]
cat("Train rows:", nrow(train), "| Test rows:", nrow(test), "\n")

form <- log(price) ~ short + short:years + festival + premise_type + district
model <- lm(form, data = train)
s <- summary(model); print(s)

# ---- Are the ordinary standard errors trustworthy? ----
# lm() assumes every row is independent with the same error variance. Neither
# holds here: one shop is priced on hundreds of days, so its rows share the
# shop's own pricing habits, and the spread of errors differs between items.
# Then the usual standard errors are too small and the p-values too optimistic.
# 1. Breusch-Pagan test: does the error variance depend on the predictors?
bp <- lmtest::bptest(model)
# 2. Multicollinearity: generalised VIF on the main effects (the item x year
#    interaction is left out, because an interaction is collinear with its own
#    main effects by construction). GVIF^(1/(2*Df)) above ~2.2 (VIF 5) is a warning.
vif_tab <- car::vif(lm(log(price) ~ short + years + festival + premise_type + district, data = train))
vif_tab <- data.table(term = rownames(vif_tab), gvif = round(vif_tab[, 1], 3), df = vif_tab[, 2],
                      gvif_adj = round(vif_tab[, 3], 3))
print(vif_tab)
# 3. Standard errors clustered by shop (HC1): valid when rows of one shop are
#    correlated and variances differ. Estimates stay the same, only the
#    uncertainty changes.
ct <- lmtest::coeftest(model, vcov. = sandwich::vcovCL(model, cluster = ~premise_code, type = "HC1"))
robust <- data.table(term = rownames(ct), est = ct[, 1], se_cluster = ct[, 2], p_cluster = signif(ct[, 4], 3))
robust <- merge(data.table(term = rownames(coef(s)), se_ols = coef(s)[, 2], p_ols = signif(coef(s)[, 4], 3)), robust, by = "term")
robust[, `:=`(pct_effect = round(100 * (exp(est) - 1), 2), se_ratio = round(se_cluster / se_ols, 1),
              ci_low_pct = round(100 * (exp(est - 1.96 * se_cluster) - 1), 2),
              ci_high_pct = round(100 * (exp(est + 1.96 * se_cluster) - 1), 2))]
key_terms <- robust[grepl("^festival|:years$|^premise_type|^district", term),
  .(term, pct_effect, ci_low_pct, ci_high_pct, p_ols, p_cluster, se_ratio)]
cat("\nOrdinary vs shop-clustered standard errors (key terms):\n"); print(key_terms)
fwrite(key_terms, file.path(out_dir, "03_robust_se.csv"))
diag <- data.table(check = c("Breusch-Pagan statistic", "Breusch-Pagan p-value", "Largest adjusted GVIF",
                             "Median SE inflation from clustering (x)", "Shops (clusters)"),
                   value = c(round(bp$statistic, 1), signif(bp$p.value, 3), max(vif_tab$gvif_adj),
                             median(key_terms$se_ratio), uniqueN(train$premise_code)))
print(diag); fwrite(diag, file.path(out_dir, "03_diagnostics.csv"))
fwrite(vif_tab, file.path(out_dir, "03_vif.csv"))

# ---- Evaluation ----
rmse <- function(a, p) sqrt(mean((a - p)^2))
mape <- function(a, p) 100 * mean(abs(a - p) / a)

# The headline R-squared is inflated: most of it is just "Nescafe costs more
# than sugar". The honest measure is how much of the price variation WITHIN an
# item the model explains, compared with a model that only knows the item.
m_item <- lm(log(price) ~ short, data = train)
r2_within <- 1 - sum(residuals(model)^2) / sum(residuals(m_item)^2)

# predictions are turned back into RM with a smearing correction for the log model
smear <- mean(exp(residuals(model)))
pred_test <- exp(predict(model, newdata = test)) * smear

# Baseline 1: average 2023-2025 price of the item
base1 <- train[, .(b = mean(price)), by = short][test, on = "short"]$b
# Baseline 2 (hard): the shop's own median price for that item in Oct-Dec 2025,
# falling back to baseline 1 when the shop did not sell the item then
last <- train[date >= as.Date("2025-10-01"), .(b = median(price)), by = .(premise_code, short)]
base2 <- last[test, on = .(premise_code, short)]$b
base2[is.na(base2)] <- base1[is.na(base2)]

ev <- data.table(
  measure = c("R-squared (train, log scale, includes item differences)", "R-squared within items (train)",
              "RMSE 2026, RM: model", "RMSE 2026, RM: baseline item average", "RMSE 2026, RM: baseline last known shop price",
              "MAPE 2026 %: model", "MAPE 2026 %: baseline item average", "MAPE 2026 %: baseline last known shop price"),
  value = round(c(s$r.squared, r2_within,
                  rmse(test$price, pred_test), rmse(test$price, base1), rmse(test$price, base2),
                  mape(test$price, pred_test), mape(test$price, base1), mape(test$price, base2)), 4))
print(ev); fwrite(ev, file.path(out_dir, "03_evaluation.csv"))
# Reading: the model explains the systematic effects (trend, festival, shop type,
# district), but for next-year prices at a given shop, its last price is a better
# guess, because shop prices are sticky. Use the model to explain, not to forecast.

per_item <- data.table(short = test$short, actual = test$price, pred = pred_test)[
  , .(rmse = round(rmse(actual, pred), 3), mape_pct = round(100 * mean(abs(actual - pred) / actual), 2)), by = short]
print(per_item); fwrite(per_item, file.path(out_dir, "03_test_error_by_item.csv"))

# ---- Readable effects ----
co <- as.data.table(coef(s), keep.rownames = "term")
setnames(co, c("term", "est", "se", "t", "p"))
co[, `:=`(pct_effect = round(100 * (exp(est) - 1), 2), p = signif(p, 3))]
fwrite(co, file.path(out_dir, "03_coefficients.csv"))

fest <- key_terms[grepl("^festival", term), .(festival = sub("festival", "", term), pct_effect, ci_low_pct, ci_high_pct, p_ols, p_cluster)]
cat("\nFestival run-up effect (", festive_days_before, " days before), % vs normal days:\n", sep = ""); print(fest)
trend <- key_terms[grepl(":years$", term), .(item = sub("short(.*):years", "\\1", term), pct_per_year = pct_effect, ci_low_pct, ci_high_pct, p_ols, p_cluster)][order(-pct_per_year)]
cat("\nPrice trend per item, % per year:\n"); print(trend)
shopt <- co[grepl("^premise_type", term), .(shop_type = sub("premise_type", "", term), pct_vs_pasar_mini = pct_effect, p)]
cat("\nShop type effect, % vs Pasar Mini:\n"); print(shopt)
dist <- co[grepl("^district", term), .(district = sub("district", "", term), pct_vs_timur_laut = pct_effect, p)]
cat("\nDistrict effect, % vs Timur Laut:\n"); print(dist)
fwrite(trend, file.path(out_dir, "03_trend_per_item.csv")); fwrite(fest, file.path(out_dir, "03_festival_effects.csv"))

p <- ggplot(trend, aes(reorder(item, pct_per_year), pct_per_year, fill = pct_per_year > 0)) + geom_col() + coord_flip() +
  scale_fill_manual(values = c(`TRUE` = col_acc, `FALSE` = col_main), guide = "none") +
  labs(title = "Yearly price trend per ingredient (2023-2025, Penang)", x = NULL, y = "% change per year")
ggsave(file.path(fig_dir, "03_trend_per_item.png"), p, width = 8, height = 4.5, dpi = 150)

# ---- Sensitivity: how long is the festival run-up? ----
sens <- rbindlist(lapply(c(7, 14, 21, 28), function(w) {
  tr <- copy(train)[, festival := tag_festival(date, w)]
  m2 <- lm(form, data = tr); c2 <- coef(summary(m2))
  rows <- grep("^festival", rownames(c2))
  data.table(window_days = w, festival = sub("festival", "", rownames(c2)[rows]),
             pct_effect = round(100 * (exp(c2[rows, 1]) - 1), 2), p = signif(c2[rows, 4], 3))
}))
print(dcast(sens, festival ~ window_days, value.var = "pct_effect"))
fwrite(sens, file.path(out_dir, "03_sensitivity_window.csv"))
p <- ggplot(sens, aes(window_days, pct_effect, colour = festival)) + geom_line() + geom_point() +
  geom_hline(yintercept = 0, linetype = 2) + scale_x_continuous(breaks = c(7, 14, 21, 28)) +
  labs(title = "Festival effect vs length of the run-up window", x = "Days before festival", y = "% effect on price", colour = NULL)
ggsave(file.path(fig_dir, "03_sensitivity_window.png"), p, width = 7, height = 4, dpi = 150)

# ---- Residual checks ----
png(file.path(fig_dir, "03_residuals.png"), width = 1100, height = 900, res = 130)
par(mfrow = c(2, 2)); plot(model, which = 1:4); dev.off()

set.seed(24); smp <- sample(nrow(test), min(5000, nrow(test)))
p <- ggplot(data.table(actual = test$price[smp], pred = pred_test[smp], item = test$short[smp]), aes(actual, pred, colour = item)) +
  geom_point(alpha = .4, size = 1) + geom_abline(linetype = 2) +
  labs(title = "2026 test set: predicted vs actual price (5,000 random rows)", x = "Actual (RM)", y = "Predicted (RM)", colour = NULL)
ggsave(file.path(fig_dir, "03_pred_vs_actual.png"), p, width = 8, height = 5.5, dpi = 150)
cat("\nDone: figures/03_*, outputs/03_*\n")
