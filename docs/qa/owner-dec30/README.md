# Owner Sale Review

PR #59 uses fictional sellers, local storage, fixed test prices and a mock receipt endpoint. No production sessions or delivery credentials are involved. The screenshots use Chromium at 390 x 844, 834 x 1194 and 1194 x 834 CSS pixels. The keyboard views simulate the remaining screen height at 495, 716 and 455 pixels respectively. They do not show a native iOS keyboard. Customer history is captured at full scroll length.

## Screens

| Screen | Phone | iPad Portrait | iPad Landscape |
|---|---|---|---|
| Home | [View](phone-01-home.png) | [View](ipad-01-home.png) | [View](ipad-wide-01-home.png) |
| Seller | [View](phone-02-seller.png) | [View](ipad-02-seller.png) | [View](ipad-wide-02-seller.png) |
| Name | [View](phone-03-name.png) | [View](ipad-03-name.png) | [View](ipad-wide-03-name.png) |
| Business | [View](phone-04-business.png) | [View](ipad-04-business.png) | [View](ipad-wide-04-business.png) |
| Business Name | [View](phone-05-business-name.png) | [View](ipad-05-business-name.png) | [View](ipad-wide-05-business-name.png) |
| Contact | [View](phone-contact.png) | [View](ipad-contact.png) | [View](ipad-wide-contact.png) |
| Keyboard | [View](phone-keyboard.png) | [View](ipad-keyboard.png) | [View](ipad-wide-keyboard.png) |
| Confirmation | [View](phone-confirmation.png) | [View](ipad-confirmation.png) | [View](ipad-wide-confirmation.png) |
| Mid Hold | [View](phone-mid-hold.png) | [View](ipad-mid-hold.png) | [View](ipad-wide-mid-hold.png) |
| Dental Closed | [View](phone-dental-closed.png) | [View](ipad-dental-closed.png) | [View](ipad-wide-dental-closed.png) |
| Dental Open | [View](phone-dental-open.png) | [View](ipad-dental-open.png) | [View](ipad-wide-dental-open.png) |
| Dental Picked | [View](phone-dental-picked.png) | [View](ipad-dental-picked.png) | [View](ipad-wide-dental-picked.png) |
| Coins | [View](phone-06-coins.png) | [View](ipad-06-coins.png) | [View](ipad-wide-06-coins.png) |
| Coin Count | [View](phone-07-coin-count.png) | [View](ipad-07-coin-count.png) | [View](ipad-wide-07-coin-count.png) |
| Purity | [View](phone-08-purity.png) | [View](ipad-08-purity.png) | [View](ipad-wide-08-purity.png) |
| Custom Silver | [View](phone-custom-silver.png) | [View](ipad-custom-silver.png) | [View](ipad-wide-custom-silver.png) |
| Type | [View](phone-09-type.png) | [View](ipad-09-type.png) | [View](ipad-wide-09-type.png) |
| Other | [View](phone-other.png) | [View](ipad-other.png) | [View](ipad-wide-other.png) |
| Weight | [View](phone-10-weight.png) | [View](ipad-10-weight.png) | [View](ipad-wide-10-weight.png) |
| Another | [View](phone-11-another.png) | [View](ipad-11-another.png) | [View](ipad-wide-11-another.png) |
| Review | [View](phone-12-review.png) | [View](ipad-12-review.png) | [View](ipad-wide-12-review.png) |
| Percent | [View](phone-13-percent.png) | [View](ipad-13-percent.png) | [View](ipad-wide-13-percent.png) |
| Customer Offer | [View](phone-14-customer-offer.png) | [View](ipad-14-customer-offer.png) | [View](ipad-wide-14-customer-offer.png) |
| Offer | [View](phone-15-offer.png) | [View](ipad-15-offer.png) | [View](ipad-wide-15-offer.png) |
| Breakdown | [View](phone-16-breakdown.png) | [View](ipad-16-breakdown.png) | [View](ipad-wide-16-breakdown.png) |
| Payment | [View](phone-17-payment.png) | [View](ipad-17-payment.png) | [View](ipad-wide-17-payment.png) |
| Paid | [View](phone-18-paid.png) | [View](ipad-18-paid.png) | [View](ipad-wide-18-paid.png) |
| Receipt Email | [View](phone-19-receipt-email.png) | [View](ipad-19-receipt-email.png) | [View](ipad-wide-19-receipt-email.png) |
| Customers | [View](phone-20-customers.png) | [View](ipad-20-customers.png) | [View](ipad-wide-20-customers.png) |
| Customer | [View](phone-21-customer.png) | [View](ipad-21-customer.png) | [View](ipad-wide-21-customer.png) |
| Edit | [View](phone-22-edit.png) | [View](ipad-22-edit.png) | [View](ipad-wide-22-edit.png) |
| Mixed | [View](phone-23-mixed.png) | [View](ipad-23-mixed.png) | [View](ipad-wide-23-mixed.png) |
| Lab Ticket | [View](phone-24-lab-ticket.png) | [View](ipad-24-lab-ticket.png) | [View](ipad-wide-24-lab-ticket.png) |
| Waiting | [View](phone-25-waiting.png) | [View](ipad-25-waiting.png) | [View](ipad-wide-25-waiting.png) |
| Lab Review | [View](phone-26-lab-review.png) | [View](ipad-26-lab-review.png) | [View](ipad-wide-26-lab-review.png) |
| Lab Result | [View](phone-27-lab-result.png) | [View](ipad-27-lab-result.png) | [View](ipad-wide-27-lab-result.png) |

## First Screenshot Review

| Finding | Change |
|---|---|
| The Mixed row ran under the phone footer. | Reduced sample height and tightened the gaps above Dental. |
| The bottom keypad row disappeared on the phone coin page. | Placed count and weight side by side. |
| The Home market labels repeated the unit and wrapped unevenly. | Shortened the silver heading and aligned the two prices. |
| The sale subtitle crowded the chain on phones. | Kept the action title and chain alone at that size. |
| Leads and Questions fell below the landscape fold. | Reduced the landscape spot panel and card heights. |
| The large portrait metal tiles had empty right sides. | Stacked bigger pieces above centered names. |
| The portrait item preview was squeezed beside split labels. | Gave the piece its own row above the presets. |
| Edit Customer's Save button fell below the phone sheet. | Paired the actions and tightened field spacing. |
| The landscape coin list touched the Back bar. | Sized the five rows to the available height. |
| The landscape percentage panel crossed the footer. | Shortened presets and reduced vertical padding. |
| The email sheet input touched Send Email. | Added a gap above the action. |
| The receipt check and Paid heading crowded each other. | Separated the status, amount and receipt number. |

## Second Screenshot Review

| Finding | Change |
|---|---|
| Landscape weight split 7.5 over two lines beside the unit. | Stacked values and units in coin mode and sized each value by digit count. |
| The short landscape keyboard view hid part of the heading. | Put contact and name fields side by side when tablet height is limited. |
| Other pushed To Be Determined behind the footer. | Reduced the piece only when the manual entry field opens. |
| The phone book broke the area code away from its number. | Kept formatted phone numbers together. |
| The portrait Coins and Sweeps row was as tall as a picture tile. | Reduced the type-only row height. |
| The business name ran into the customer's name. | Added a thin separator between them. |
| The phone greeting left Dennis on a line by itself. | Reduced the phone display size. |
| Narrow preset buttons left the second line aligned to one side. | Centered their labels and balanced wrapping. |
| The portrait payout values were small beside the percentage. | Increased the size of both payout figures equally. |
| The phone tray ended flush against Cancel. | Reserved clearance and scrolled only when a choice would be obscured. |
| The phone Edit sheet had almost no clearance below Save. | Tightened label spacing and reserved bottom padding. |
| The tablet keypad numerals were small relative to the keys. | Enlarged the numerals while retaining the same layout. |

## Materials

Gold, silver, platinum, palladium and Dental use the existing ring, flatware, bar, spool and crown renders. Coins and Jeweler Sweeps use type alone. The missing matching assets are a transparent three-quarter render of a small stack of silver coins and a shallow tray of actual mixed jeweler sweepings, with the same light and scale as the existing counter pieces. The public coin images have rectangular photo backgrounds.

Mixed keeps the description Dental Mixed. It uses the existing mixed assay record format and remains unpriced until the lab percentages are entered. The four single-metal choices use existing purities and To Be Determined. Historical gold and palladium descriptions continue to open in the corresponding metal flow.
