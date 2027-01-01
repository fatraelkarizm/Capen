# Capen - run the whole analysis in order (from the project root folder)
for (s in c("00_get_data.R", "01_eda_cafe_cost_index.R",
            "02_problem1_kmeans_where_to_buy.R", "03_problem2_regression_when_prices_rise.R")) {
  cat("\n==========", s, "==========\n")
  source(s, echo = FALSE, local = new.env())
}
