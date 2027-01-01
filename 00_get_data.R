# Capen - Step 0: download PriceCatcher data and keep Penang cafe ingredients
#
# Source: PriceCatcher, Ministry of Domestic Trade and Cost of Living (KPDN),
# published on data.gov.my under CC BY 4.0.
#   https://data.gov.my/data-catalogue/pricecatcher
# One file per month: date, premise_code, item_code, price.
# The script downloads each month, keeps only Penang shops and the 9 basket
# items, and saves one small CSV. Downloaded files are cached in data/raw.

source("R/common.R")
suppressPackageStartupMessages(library(arrow))

months <- format(seq(as.Date("2023-01-01"), as.Date("2026-12-01"), by = "month"), "%Y-%m")
base_url <- "https://storage.data.gov.my/pricecatcher/"
raw_dir <- file.path(data_dir, "raw"); dir.create(raw_dir, showWarnings = FALSE)

get_file <- function(name) {
  dest <- file.path(raw_dir, name)
  if (!file.exists(dest)) download.file(paste0(base_url, name), dest, mode = "wb", quiet = TRUE)
  dest
}

# lookup tables: shops and items
premise <- as.data.table(read_parquet(get_file("lookup_premise.parquet")))
item    <- as.data.table(read_parquet(get_file("lookup_item.parquet")))
premise[, `:=`(premise_type = trimws(premise_type), premise = trimws(sub("^'", "", premise)))]  # fix trailing spaces and stray quotes
penang  <- premise[state == "Pulau Pinang", .(premise_code, premise, premise_type, district)]
cat("Penang shops in the lookup table:", nrow(penang), "\n")

all <- rbindlist(lapply(months, function(m) {
  d <- as.data.table(read_parquet(get_file(paste0("pricecatcher_", m, ".parquet"))))
  d <- d[premise_code %in% penang$premise_code & item_code %in% basket$item_code]
  cat(m, ":", nrow(d), "rows\n")
  d
}))
all[, date := as.Date(date)]

prices <- merge(all, penang, by = "premise_code")
prices <- merge(prices, basket, by = "item_code")
prices <- merge(prices, item[, .(item_code, item, unit)], by = "item_code")
setcolorder(prices, c("date", "premise_code", "premise", "premise_type", "district",
                      "item_code", "short", "item", "unit", "price"))
setorder(prices, date, premise_code, item_code)

fwrite(prices, file.path(data_dir, "penang_cafe_prices.csv"))
cat(sprintf("\nSaved %d rows | %d shops | %s to %s\n", nrow(prices),
            uniqueN(prices$premise_code), min(prices$date), max(prices$date)))
