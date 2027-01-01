# Capen - shared settings and helpers
# Sourced by every script. Run all scripts from the project root folder.

# sandwich + lmtest: clustered standard errors; car: variance inflation factors
pkgs <- c("data.table", "ggplot2", "arrow", "cluster", "scales", "sandwich", "lmtest", "car")
for (p in pkgs) {
  if (!requireNamespace(p, quietly = TRUE)) install.packages(p, repos = "https://cloud.r-project.org")
}
suppressPackageStartupMessages({
  library(data.table)
  library(ggplot2)
  library(scales)
})

data_dir <- "data"; fig_dir <- "figures"; out_dir <- "outputs"
for (d in c(data_dir, fig_dir, out_dir)) dir.create(d, showWarnings = FALSE)
set.seed(24)

# Colours used in every chart
col_main <- "#482078"   # purple
col_acc  <- "#f08800"   # orange
theme_set(theme_minimal(base_size = 11))

# ---- The cafe ingredient basket ----
# Chosen because a typical kopitiam / cafe uses them every day and because
# each one is priced in many Penang shops (checked on November 2026 data).
basket <- data.table(
  item_code = c(1589, 917, 1110, 883, 206, 2114, 2060, 1650, 929),
  short     = c("Sugar 1kg", "Wheat flour 1kg", "Eggs grade B x30", "Sweetened creamer 500g",
                "Margarine 480g", "Milo 900g", "Fresh milk 946ml", "Tea bags x100", "Nescafe 200g")
)

# ---- Malaysian festival dates (first day), 2023-2026 ----
# Source: federal public holiday lists. Check against the official gazette.
festivals <- data.table(
  festival = rep(c("Chinese New Year", "Hari Raya Aidilfitri", "Deepavali"), each = 4),
  date = as.Date(c("2023-01-22", "2024-02-10", "2025-01-29", "2026-02-17",
                   "2023-04-22", "2024-04-10", "2025-03-31", "2026-03-20",
                   "2023-11-12", "2024-10-31", "2025-10-20", "2026-11-08"))
)
festive_days_before <- 21   # the "run-up" window before each festival

# Load the clean Penang file made by 00_get_data.R
load_prices <- function() {
  f <- file.path(data_dir, "penang_cafe_prices.csv")
  if (!file.exists(f)) stop("Run 00_get_data.R first to create ", f)
  d <- fread(f)
  d[, date := as.Date(date)]
  d
}
