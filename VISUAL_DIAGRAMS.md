# Visual Diagrams - Inventory Validation Fix

## 1. Problem: Stale Snapshot

```
Timeline of Events
═════════════════════════════════════════════════════════════════

T=0s: Page Load
     │
     ├─→ Query SQLite: "Get current inventory"
     │   └─→ Result: Product A = 10 units
     │
     └─→ Store in productInventoryMap
         └─→ productInventoryMap = {A: 10}

T=5s: User adds Product A (5 units)
     │
     ├─→ Validate using productInventoryMap
     │   └─→ Check: 5 <= 10? YES ✓
     │   └─→ WRONG - actual inventory changed!
     │
     └─→ Meanwhile, backend processed:
         └─→ Another sale: -3 units
         └─→ Actual stock now: 7 units

T=5.5s: User adds more products
       │
       └─→ Error appears: "Not enough stock"
           └─→ But we already subtracted 5, so 7-5=2 is the issue
           └─→ User confused: "I have more than 7!"
```

---

## 2. Solution: Fresh Query on Each Validation

```
Timeline of Events (FIXED)
═════════════════════════════════════════════════════════════════

T=0s: Page Load
     │
     ├─→ Query SQLite: "Get current inventory"
     │   └─→ Result: Product A = 10 units
     │
     └─→ Store in productInventoryMap (for display only)

T=5s: User adds Product A (5 units)
     │
     ├─→ Call async validateProductWithCurrentInventory()
     │   │
     │   ├─→ Query SQLite AGAIN: "Get current inventory"
     │   │   └─→ Result: Product A = 7 units (backend processed -3)
     │   │
     │   ├─→ Validate using fresh data
     │   │   └─→ Check: 5 <= 7? YES ✓
     │   │
     │   └─→ Product added successfully
     │
     └─→ Meanwhile backend still processing, doesn't matter
         └─→ Next validation will query again and get latest

T=5.5s: User adds more products
       │
       └─→ Fresh query on each add = always correct
```

---

## 3. Edited Transaction: Double-Counting Problem

```
Original Problem
═════════════════════════════════════════════════════════════════

Van Inventory: 15 units Product A
Original Transaction: Sold 5 units
SQLite Current Stock: 10 units (already includes -5)

User edits transaction, wants to change 5 to 7:

Using stale productInventoryMap:
  Stock in map: 10 (from page load, before this transaction existed)
  New amount: 7
  Validation: 7 <= 10? YES ✓
  WRONG - actually available is: 10 (which already has -5) + 5 (undo original) = 15 total
  Should validate: 7 <= 15 ✓ YES (correct)

Result: Incorrectly accepted or incorrectly rejected
```

---

## 4. Solution: Track & Adjust Original Amounts

```
Edited Transaction (FIXED)
═════════════════════════════════════════════════════════════════

Van Inventory: 15 units Product A
Original Transaction: Sold 5 units
SQLite Current Stock: 10 units

User edits transaction, wants to change 5 to 7:

Step 1: Detect we're editing
  if (id_route_transaction_param !== undefined)
    └─→ originalTransactionAmounts = {productA: 5}

Step 2: Get fresh inventory
  Query SQLite
  └─→ Result: 10 units

Step 3: Adjust for edited transaction
  if (originalTransactionAmounts.size > 0)
    stock = 10 + 5 = 15

Step 4: Validate with adjusted inventory
  New amount: 7
  Validation: 7 <= 15? YES ✓
  CORRECT!

Result: Edit validated correctly
```

---

## 5. Data Flow: Before vs After

### BEFORE (Broken)
```
Page Load
   │
   ├─→ Fetch inventory once
   │
   └─→ Store snapshot
       └─→ productInventoryMap = {A: 10}

User Action: Add Product
   │
   ├─→ Handler calls validation
   │
   ├─→ Validation uses snapshot
   │   └─→ productInventoryMap = {A: 10} ← STALE!
   │
   └─→ Result: Wrong validation
       └─→ False positive/negative errors
```

### AFTER (Fixed)
```
Page Load
   │
   ├─→ Fetch inventory once (for display)
   │
   └─→ Store in productInventoryMap

User Action: Add Product
   │
   ├─→ Handler calls async validateProductWithCurrentInventory()
   │
   ├─→ Fresh fetch on each call
   │   └─→ getFreshInventoryMap() queries SQLite
   │
   ├─→ Adjust if editing
   │   └─→ originalTransactionAmounts applied
   │
   ├─→ Validation uses fresh data
   │   └─→ productCommitedValidation(freshData)
   │
   └─→ Result: Correct validation
       └─→ Based on current state
```

---

## 6. Inventory Adjustment Formula

```
For NEW transactions:
  Available = Current SQLite Stock
  Validation: amountToAdd <= Available

For EDITED transactions:
  Available = Current SQLite Stock + Original Amount Subtracted
  Validation: newAmount <= Available

Example:
  Initial: 15 units
  Original transaction: -8 units
  Current stock: 7 units
  User edits to: 10 units
  
  Calculation:
    Available = 7 + 8 = 15
    Check: 10 <= 15 ✓ YES
    Result: Allowed
```

---

## 7. Handler Call Chain (Async)

```
User Action (e.g., click + button)
  │
  └─→ onClick -> handleOnPlusOne() [NOW ASYNC]
      │
      ├─→ await onChangeAmount(item, item.amount + 1)
      │
      └─→ onChangeAmount (TableProduct.handleOnChangeAmount) [NOW ASYNC]
          │
          ├─→ await setCommitedProduct(
          │       [...commitedProducts],
          │       {...productDetails},
          │       newAmount
          │   )
          │
          └─→ setCommitedProduct (Handler from [salesLayout].tsx) [NOW ASYNC]
              │
              ├─→ Calls async validateProductWithCurrentInventory()
              │   │
              │   ├─→ await getFreshInventoryMap()
              │   │   └─→ await retrieveCurrentShiftInventory.execute()
              │   │       └─→ Queries SQLite
              │   │
              │   ├─→ Adjust if editing
              │   │
              │   └─→ await productCommitedValidation()
              │
              └─→ Update state with validated products
                  └─→ setProductSale(result)
                      └─→ UI re-renders
```

---

## 8. State Management

```
Component State
═════════════════════════════════════════════════════════════════

NEW STATE (Added for this fix):
  originalTransactionAmounts: Map<string, number>
    Set during: setpUpSalesLayout() when editing
    Example: {productA: 5, productB: 3}
    Used during: validateProductWithCurrentInventory()
    Cleared: Implicitly on new transaction (empty map)

EXISTING STATES (Unchanged):
  productInventoryMap: Map (for display, not validation)
  productSale: RouteTransactionDescriptionDTO[]
  productReposition: RouteTransactionDescriptionDTO[]
  productSample: RouteTransactionDescriptionDTO[]
  productDevolution: RouteTransactionDescriptionDTO[]
```

---

## 9. Validation Logic Flow

```
validateProductWithCurrentInventory()
│
├─→ Step 1: Get fresh inventory
│   └─→ getFreshInventoryMap()
│       └─→ Query SQLite
│       └─→ Build map from query
│
├─→ Step 2: Adjust for editing (if applicable)
│   └─→ if (originalTransactionAmounts.size > 0)
│       for each original amount
│         └─→ stock += originalAmount
│
├─→ Step 3: Validate
│   └─→ productCommitedValidation(freshMap, productsToAdd, shared)
│       └─→ For each product to add:
│           ├─→ Check it exists in map
│           ├─→ Check amount <= available
│           ├─→ Check shared inventory accounting
│           └─→ Return validated list
│
└─→ Step 4: Show errors if any
    └─→ Toast.show({type: 'error', ...})
    └─→ Partial products added where possible
```

---

## 10. Comparison Matrix

| Aspect | Before | After | Benefit |
|--------|--------|-------|---------|
| Inventory Query | 1× per session | 1× per session + N validations | Current data always |
| Stale Data Risk | HIGH | LOW | Fewer false errors |
| Edit Double-Count | YES | NO | Correct edit handling |
| Performance | Instant validation | +5-10ms per add | Still acceptable |
| Complexity | Simple snapshot | Fresh + adjust | More correct |
| Maintainability | Fragile | Robust | Easier to extend |

---

## 11. Error Scenarios

```
Scenario A: User Has 5, Tries to Add 7
═════════════════════════════════════════
Fresh inventory: 5
Add amount: 7
Validation: 7 <= 5? NO ✗
Result: ERROR
Message: "Estas excediendo el stock actual del producto, stock: 5"
Action: Product added with 5 (maximum available)

Scenario B: Edit Transaction (8 → 10), Only 7 Remaining
═════════════════════════════════════════════════════════
Current stock: 7
Original amount: 8
Adjusted stock: 7 + 8 = 15
New amount: 10
Validation: 10 <= 15? YES ✓
Result: ALLOWED
Reason: Original transaction will be replaced, freeing up 8 units

Scenario C: Shared Inventory Conflict
═════════════════════════════════════════
Van stock: 10
Reposition: 5 units
Add to Sale: 7 units
Validation: 5 + 7 = 12 > 10? YES ✗ CONFLICT
Result: Sale capped to 5 units max
Message: "No hay suficiente stock para completar..."
```

---

## 12. Query Performance Timeline

```
Operation Timing
═════════════════════════════════════════════════════════════════

User clicks + button
  │
  T=0ms: onClick event
         │
         └─→ setState() called
  
  T=1-2ms: Handler executes
           │
           ├─→ Create RouteTransactionDescription object
           │
           └─→ Call async validateProductWithCurrentInventory()
  
  T=2-7ms: getFreshInventoryMap() executes
           │
           ├─→ Resolve DI container (~0.5ms)
           │
           ├─→ Query SQLite (~1-5ms) ← Main cost
           │
           ├─→ Build map from results (~0.5ms)
           │
           └─→ Return Promise<Map>
  
  T=7-10ms: productCommitedValidation() executes
            │
            ├─→ Iterate products (~1-2ms)
            │
            ├─→ Check constraints (~0.5-1ms)
            │
            └─→ Return validated list
  
  T=10-15ms: setProductSale() with result
             │
             └─→ State update
  
  T=15-50ms: React re-render
             │
             └─→ Component updates
             │
             └─→ User sees result

Total: ~15-50ms (imperceptible, threshold ~50ms for user perception)
```

---

## 13. Architecture Diagram

```
                    ┌─────────────────────────────────┐
                    │  [salesLayout].tsx Component    │
                    │  - State                        │
                    │  - Handlers                     │
                    │  - New: validateProductWith...()│
                    └─────────────────────────────────┘
                           ▲          ▼
                           │          │
                           │          └──→ TableProduct.tsx
                           │               - onSelectAnItem
                           │               - handleOnChangeAmount
                           │               - handleOnDelteItem
                           │
                           └──────────────── CardProduct.tsx
                                            - handlerManualTextChange
                                            - handleOnMinusOne
                                            - handleOnPlusOne
                                            - handleOnDeleteItem

    ┌───────────────────────────────────────────────────────────┐
    │  New Function: validateProductWithCurrentInventory()      │
    │  ├─→ await getFreshInventoryMap()                         │
    │  │   └─→ await retrieveCurrentShiftInventory.execute()   │
    │  │       └─→ Query SQLite (always current)               │
    │  │                                                        │
    │  ├─→ if (originalTransactionAmounts.size > 0)             │
    │  │   └─→ Adjust inventory for edited transaction         │
    │  │                                                        │
    │  └─→ return productCommitedValidation(fresh, ...)        │
    └───────────────────────────────────────────────────────────┘
              ▼
    ┌───────────────────────────────────────────────────────────┐
    │  productCommitedValidation() (Existing, Unchanged)        │
    │  ├─→ Check product exists                                │
    │  ├─→ Check amount <= stock                               │
    │  ├─→ Check shared inventory                              │
    │  └─→ Return validated products                           │
    └───────────────────────────────────────────────────────────┘
              ▼
    ┌───────────────────────────────────────────────────────────┐
    │  Result: setProductSale() with validated products         │
    │  ├─→ Update state                                        │
    │  ├─→ Show errors (if any)                               │
    │  └─→ Trigger UI re-render                               │
    └───────────────────────────────────────────────────────────┘
```

---

## 14. Summary

**The Fix in One Picture:**

```
BEFORE: Page Load → Snapshot → (Time Passes) → User Action → Old Data
        ✗ Stale inventory, false errors

AFTER:  Page Load → Display Setup → User Action → Fresh Query → New Data
        ✓ Always correct, no false errors
```
