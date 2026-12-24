# Categories and inventory valuation

## Organize inventory

- Expand **Categories** in the sidebar to reveal **Main Categories** and **Subcategories**.
- Open **Main Categories** to add a main category. Expand a group to see its subcategories, open its inventory, or add a subcategory with that parent selected.
- Open **Subcategories** to search or filter by main category. Use **Add subcategory** to create a record and choose its parent.
- When you create or edit an item, choose its main category and, if applicable, a subcategory. A main-category filter includes all its subcategories and items stored directly under it.
- The Excel inventory template accepts **Subcategory**, **Purchase price per unit**, and **Currency** after the original columns. Existing templates still import. Use the main category name in the **Category** column and create unfamiliar categories before importing.

## Review value

The dashboard shows estimated current inventory value, fixed asset value, and consumable value. Use **Value by main category** and its category selector to see a subcategory breakdown. Value is current quantity held multiplied by the most recent posted receipt with both a unit cost and currency. A catalogue purchase price and currency supply the fallback.

Each currency has a separate total. Units without a usable price and currency are counted as unpriced. A recorded unit cost of zero counts as priced. The prototype includes assigned, damaged, and repair stock still held, and includes stock on archived catalogue records if those balances remain. Lost, missing, and issued consumables have already left the held quantity. These figures are estimates based on recorded costs.

## Run reports

Open **Reports** in the main sidebar and select a report from the secondary list. The selected report opens across the workspace. Use **Back to report list** to choose another report. On narrow screens, the list opens as a drawer.

- **Inventory value and quantity** gives quantities, cost source, and value by item.
- **Value by main category** and **Value by subcategory** group quantity and value by category and currency.
- **Quantity by category and subcategory** breaks units down by stock status.
- **Employee inventory value** lists outstanding allocations and estimated value. Open an employee and choose **View employee value report** to run it for that employee.

Use **As of date** for a stock snapshot based on saved opening balances and posted movements through that date. For activity and employee reports, choose a date range or one of the shortcuts. The end date also controls outstanding quantities in allocation reports. Filter by the fields relevant to the report, including category, subcategory, employee, department, tracking type, storage location, status, currency, or supplier. The CSV, Excel, and printable PDF actions use the same rows shown in the report.

The [shared workspace](shared-workspace.md) also supports main categories and subcategories, catalogue prices, receipt costs, and CSV export of quantity and value by category and currency. The shared valuation includes assigned, damaged, and repair stock that the organization still holds. Good returns reopen availability. Missing and lost items reduce held stock. Use **Handovers and returns** to review shared employee allocations and clearance.
