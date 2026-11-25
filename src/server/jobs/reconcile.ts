import { reconcileInventory } from "@/modules/inventory/service";

export async function runInventoryReconciliationJob() {
  const result = await reconcileInventory();

  if (result.mismatches.length > 0) {
    console.error(
      `Inventory reconciliation found ${result.mismatches.length} mismatch(es) across ${result.checked} variants.`,
    );
  } else {
    console.log(`Inventory reconciliation passed for ${result.checked} variants.`);
  }

  return result;
}
