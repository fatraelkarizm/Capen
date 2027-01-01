# Capen - Step 1: exploratory analysis, cleaning, and the Cafe Cost Index
# "What do cafe ingredients cost in Penang?"

source("R/common.R")
d <- load_prices()

# ---- Data quality ----
cat("Rows:", nrow(d), "| Shops:", uniqueN(d$premise_code), "| Items:", uniqueN(d$item_code),
    "| Dates:", format(min(d$date)), "to", format(max(d$date)), "\n")
cat("Missing prices:", sum(is.na(d$price)), "\n")
cat("Duplicate shop-item-day rows:", sum(duplicated(d[, .(date, premise_code, item_code)])), "\n")

# Outliers: a price below half or above twice the item's overall median is
# treated as a typing error (e.g. RM 1,420 for 30 eggs) and removed.
# Normal shop-to-shop differences stay inside this range.
d[, rel := price / median(price), by = item_code]
outl <- d[rel < 0.5 | rel > 2]
cat("Outliers removed:", nrow(outl), "\n"); print(outl[, .(date, premise, short, price)])
d <- d[rel >= 0.5 & rel <= 2][, rel := NULL]
fwrite(d, file.path(data_dir, "penang_cafe_prices_clean.csv"))

# ---- Descriptive statistics per item ----
desc <- d[, .(observations = .N, shops = uniqueN(premise_code), first_seen = min(date),
              min = min(price), median = median(price), mean = round(mean(price), 2),
              max = max(price), sd = round(sd(price), 2)), by = short][order(short)]
print(desc); fwrite(desc, file.path(out_dir, "01_item_summary.csv"))

p <- ggplot(d, aes(reorder(short, price, median), price)) +
  geom_boxplot(fill = "#d6cbe6", outlier.size = 0.4) + coord_flip() +
  labs(title = "Price distribution per ingredient (Penang, 2023-2026)", x = NULL, y = "Price (RM)")
ggsave(file.path(fig_dir, "01_price_distribution.png"), p, width = 8, height = 5, dpi = 150)

# ---- Monthly median price per item ----
d[, month := as.Date(format(date, "%Y-%m-01"))]
monthly <- d[, .(price = median(price), n = .N), by = .(month, short)]
p <- ggplot(monthly, aes(month, price)) + geom_line(colour = col_main) +
  geom_vline(data = festivals, aes(xintercept = date), colour = col_acc, linetype = 3) +
  facet_wrap(~short, scales = "free_y", ncol = 3) +
  labs(title = "Monthly median price in Penang (dotted lines = festivals)", x = NULL, y = "RM")
ggsave(file.path(fig_dir, "01_monthly_prices.png"), p, width = 10, height = 7, dpi = 150)

# ---- Cafe Cost Index: cost of buying one of each basket item ----
# Only items priced since January 2024 are used, so the index compares like with like.
idx_items <- d[, .(first = min(date)), by = short][first <= as.Date("2024-01-31"), short]
cat("Items in the Cafe Cost Index:", paste(idx_items, collapse = ", "), "\n")
cci <- monthly[short %in% idx_items & month >= as.Date("2024-01-01"),
               .(cost = sum(price), items = .N), by = month][items == length(idx_items)]
cci[, change_pct := 100 * (cost / cost[1] - 1)]
print(cci[c(1, .N)]); fwrite(cci, file.path(out_dir, "01_cafe_cost_index_monthly.csv"))
p <- ggplot(cci, aes(month, cost)) + geom_line(colour = col_main, linewidth = 1) + geom_point(colour = col_main) +
  labs(title = "Cafe Cost Index: monthly cost of the ingredient basket in Penang",
       subtitle = paste("Basket:", paste(idx_items, collapse = ", ")), x = NULL, y = "RM")
ggsave(file.path(fig_dir, "01_cafe_cost_index.png"), p, width = 9, height = 4.5, dpi = 150)

# Cafe Cost Index by district and shop type, last 6 months
recent <- d[date >= max(date) - 182 & short %in% idx_items]
by_grp <- function(g) {
  m <- recent[, .(price = median(price)), by = c(g, "short")]
  m[, .(cost = round(sum(price), 2), items = .N), by = g][items == length(idx_items)][order(cost)]
}
cci_district <- by_grp("district"); cci_type <- by_grp("premise_type")
print(cci_district); print(cci_type)
fwrite(cci_district, file.path(out_dir, "01_cci_by_district.csv"))
fwrite(cci_type, file.path(out_dir, "01_cci_by_shop_type.csv"))

p <- ggplot(cci_type, aes(reorder(premise_type, cost), cost)) + geom_col(fill = col_main) +
  geom_text(aes(label = sprintf("RM %.2f", cost)), hjust = -0.1, size = 3.3) + coord_flip() +
  expand_limits(y = max(cci_type$cost) * 1.15) +
  labs(title = "Cafe Cost Index by shop type (last 6 months)", x = NULL, y = "Basket cost (RM)")
ggsave(file.path(fig_dir, "01_cci_by_shop_type.png"), p, width = 8, height = 4, dpi = 150)
cat("\nDone: figures/01_*, outputs/01_*\n")
