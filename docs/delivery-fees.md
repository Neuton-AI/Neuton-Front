# Shop delivery settings

Owners and admins edit **Default delivery fee** in Profile → Shop. The value is a starting fee for new orders, not a minimum. Zero is valid. The control accepts cent amounts between 0 and 100,000. Members can view the value but cannot edit it.

`GET /api/v1/shop` and `PATCH /api/v1/shop` read and update `deliveryBaseFee` without distance or per-kilometre rate fields. Store address remains editable without a distance-calculation claim. Existing error, retry and pending-save handling apply.

The layout follows Paper **Profile / Shop**, retaining the existing form controls, spacing, typography and colors without rate-engine controls or distance copy.
