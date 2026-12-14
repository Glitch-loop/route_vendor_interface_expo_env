# Testing Guide - Inventory Validation Fix

## Overview
This guide covers all test scenarios for the inventory validation fix that ensures users don't get false "not enough product" alerts.

## Test Environment Setup

Before testing:
1. Clear all cached data on device
2. Run with fresh SQLite database
3. Have at least 5 of multiple products in van inventory
4. Have a registered store for sales

## Test Scenarios

### Scenario 1: Basic Product Addition
**Objective:** Verify validation works with current inventory

**Steps:**
1. Open sales layout page
2. Wait for inventory to load (should not show ActivityIndicator)
3. Add 3 units of Product A (which has 5+ in inventory)
4. Expected: Product adds successfully without error

**Success Criteria:**
- Product appears in product list
- No "no hay suficiente stock" banner
- Amount shows as 3

---

### Scenario 2: Multiple Products Sharing Inventory
**Objective:** Verify shared inventory calculation is correct with fresh data

**Setup:**
- Product A: 10 units total inventory
- Plan: 5 units for reposition, 3 units for sale = 8 total (2 remaining)

**Steps:**
1. Add Product A to devolution (establish base)
2. Add 5 units to reposition
3. Add 3 units to sale
4. Expected: Both succeed

**Success Criteria:**
- Reposition accepts 5 units
- Sale accepts 3 units
- No "exceeding stock" errors

---

### Scenario 3: Exceeding Available Inventory
**Objective:** Verify validation correctly rejects too much product

**Setup:**
- Product B: 7 units in inventory

**Steps:**
1. Add Product B to sale: try 10 units
2. Expected: Toast shows error, amount capped to 7

**Success Criteria:**
- Error banner appears: "Estas excediendo el stock actual del producto, stock: 7"
- Product added with 7 units (max available)

---

### Scenario 4: Edited Transaction - No Double Counting
**Objective:** Verify edited transactions don't subtract original amounts twice

**Setup:**
- Product C has 15 units
- Complete a sale with 5 units of Product C
- Create a second sale by editing the first one

**Steps:**
1. Open edit view for the completed sale with Product C (5 units)
2. Change quantity to 7 units
3. Try to add another product that uses same inventory
4. Expected: Validation should work correctly

**Success Criteria:**
- Edit calculates: 15 (current) + 5 (original subtracted) - 7 (new) = 13 available
- No "not enough stock" error when quantity change is reasonable

---

### Scenario 5: Zero/Negative Quantity Handling
**Objective:** Verify number input validation is correct

**Steps:**
1. Add Product D to sale with 2 units
2. Try to manually enter "0" in quantity
3. Try to manually enter "-5" in quantity
4. Try to click minus button when at 1 unit
5. Expected: All rejected or clamped to safe values

**Success Criteria:**
- Zero input is rejected
- Negative input converted to 0
- Minus button on 1 unit does nothing

---

### Scenario 6: Rapid Product Addition (Race Condition Check)
**Objective:** Verify no race conditions with multiple rapid additions

**Steps:**
1. Add Product E: 2 units
2. Immediately (within 100ms) add Product E again: 2 units
3. Immediately add Product E again: 2 units
4. Total attempted: 6 units (assume 5 in inventory)
5. Expected: Validation catches this

**Success Criteria:**
- Each validation uses fresh inventory
- Error appears on the 3rd addition
- Last addition either rejects or caps to available

---

### Scenario 7: Devolution Product (Independent Inventory)
**Objective:** Verify devolution doesn't trigger shared inventory validation

**Setup:**
- Product F: 8 units van inventory, need to return 3 units to customer

**Steps:**
1. Add 3 units to devolution
2. Expected: No shared inventory check needed

**Success Criteria:**
- Product F appears in devolution list
- No error about sharing with sale/reposition
- Devolution is independent

---

### Scenario 8: Sample Product (Free/No Cost)
**Objective:** Verify sample products work independently

**Setup:**
- Product G: 10 units
- Plan: 5 to sale, 2 to sample

**Steps:**
1. Add 5 units to sale
2. Add 2 units to sample
3. Expected: Both succeed

**Success Criteria:**
- Sale shows 5 units
- Sample shows 2 units
- Sample price is 0 (no charge to client)
- No conflict in validation

---

### Scenario 9: Product Not in Inventory Map
**Objective:** Verify graceful handling of missing products

**Setup:**
- Manually corrupt the inventory (delete a product SKU from SQLite)

**Steps:**
1. Open sale page
2. Try to find and add the missing product
3. Expected: Product not in catalog OR error message

**Success Criteria:**
- Either product doesn't appear in search
- Or error shown: "Actualmente no tienes stock para el producto, stock: 0"

---

### Scenario 10: Long-Running Session (Stale Prevention)
**Objective:** Verify app refreshes inventory throughout session

**Setup:**
- Complete a transaction, then try to add the same products again

**Steps:**
1. Add Product H: 3 units
2. Complete sale
3. Navigate back to same store sales page
4. Try to add Product H again
5. Expected: Fresh inventory loaded

**Success Criteria:**
- Initial page load shows updated inventory
- Can add less of Product H (since 3 were sold)
- No stale data from before transaction

---

## Performance Testing

### Response Time Check
**Objective:** Verify validation doesn't add excessive lag

**Steps:**
1. Add a product and monitor time to validation complete
2. Expected: < 500ms for SQLite query + validation

**Success Criteria:**
- UI remains responsive
- Toast appears within reasonable time
- No freezing or jank

---

## Edge Cases

### Edge Case 1: Product Amount is String vs Number
**Objective:** Verify number coercion in AutomatedCorrectionInput works

**Steps:**
1. Manually type "2.5" in quantity field
2. Expected: Parsed as 2 (integer)

**Success Criteria:**
- Input accepts "2.5"
- Stored/validated as 2

### Edge Case 2: Empty Product List
**Objective:** Verify app doesn't crash with no products

**Setup:**
- Delete all products from product table

**Steps:**
1. Open sale page
2. Expected: ActivityIndicator while loading, then empty list

**Success Criteria:**
- No crash
- Clear message or empty product list

### Edge Case 3: Concurrent Edits (Two Instances)
**Objective:** Verify concurrent access to same transaction

**Steps:**
1. Open two devices/sessions with same sales transaction
2. Device A: Edit quantity of Product I from 2 to 4
3. Device B: Try to edit same product from 2 to 5
4. Expected: One succeeds, one may fail or both recalculate

**Success Criteria:**
- App doesn't crash
- Validation is consistent

---

## Regression Testing

Run these to ensure existing functionality still works:

- [ ] Payment method selection
- [ ] Receipt printing
- [ ] Transaction completion
- [ ] Delete items from cart
- [ ] Modify quantities up/down
- [ ] Switch between sale/reposition/sample/devolution tabs
- [ ] Data persistence on back button

---

## Automated Logging (Temporary)

For debugging during testing, consider adding logs to `validateProductWithCurrentInventory`:

```typescript
console.log('Fresh inventory fetch for validation');
console.log('Original amounts:', originalTransactionAmounts);
console.log('Fresh inventory map size:', freshInventoryMap.size);
console.log('Validation result:', result);
```

Remove these before production deployment.

---

## Sign-Off Checklist

Before marking fix as complete:

- [ ] All 10 scenarios pass
- [ ] Edge cases handled gracefully
- [ ] Performance acceptable (< 500ms)
- [ ] No regression in other features
- [ ] Code reviewed for race conditions
- [ ] Testing on multiple device speeds (slow/fast)
- [ ] Tested with slow network (3G simulation)
- [ ] Type checking passes (`npx tsc --noEmit`)
- [ ] No console errors or warnings

---

## Deployment Notes

1. **Database Migration:** No schema changes required
2. **Cache Invalidation:** None needed
3. **Rollback Plan:** Revert to previous version of [salesLayout].tsx
4. **Monitoring:** Watch for "not enough stock" errors in logs post-deployment
5. **User Communication:** No user-facing changes, internal fix only
