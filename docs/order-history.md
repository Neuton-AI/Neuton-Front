# Saved order details

Order detail uses the saved delivery fee, including an explicit zero, for both the total summary and delivery section. It does not reconstruct charges from distance or current shop defaults. Order and shop contracts contain no distance or per-kilometre rate fields.

A present `deliveryDate` is formatted as a calendar date through the existing date-only formatter; a cleared (`null`) delivery date is not replaced with the order date or today's date. Saved item names, quantities, prices and total amounts remain the source for line presentation; current recipe price/name/availability and current shop fee defaults cannot rewrite them.

Every saved order line carries a boolean `costComplete` snapshot. Lines with `costComplete === false` show “Partial cost”, the cost total is labelled “Known production cost”, and the detail explains that incomplete-cost items contribute no profit. Profit and margin use the server's saved-order result; this page does not recalculate profit from known partial costs or current recipes.

Anyone with `orders.edit` in the selected shop can open the shared order form from a processing order. The form starts from the saved details, keeps the new-order draft separate, and requires a connection to load and save an edit. Saved lines keep their original pricing and cost snapshots on the server when quantities change. Newly added lines use current reviewed pricing. A save checks the order version and returns to the same order with its invoice number, fulfillment status, and payment history intact.
