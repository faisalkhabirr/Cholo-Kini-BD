import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { deliveryRates, districts, divisions, upazilas } from "@/db/schema/index";

export type DeliveryRate = {
  feeMinor: number;
  freeOverMinor: number | null;
};

export async function getDeliveryRate(districtId: string): Promise<DeliveryRate | null> {
  const [rate] = await db
    .select({
      feeMinor: deliveryRates.feeMinor,
      freeOverMinor: deliveryRates.freeOverMinor,
    })
    .from(deliveryRates)
    .where(
      and(
        eq(deliveryRates.districtId, districtId),
        eq(deliveryRates.isActive, true),
      ),
    )
    .limit(1);

  return rate ?? null;
}

export async function listDivisions() {
  return db
    .select({ id: divisions.id, name: divisions.name, bnName: divisions.bnName })
    .from(divisions)
    .orderBy(asc(divisions.name));
}

export async function listDistricts(divisionId: string) {
  return db
    .select({ id: districts.id, name: districts.name, bnName: districts.bnName })
    .from(districts)
    .where(eq(districts.divisionId, divisionId))
    .orderBy(asc(districts.name));
}

export async function listUpazilas(districtId: string) {
  return db
    .select({ id: upazilas.id, name: upazilas.name, bnName: upazilas.bnName })
    .from(upazilas)
    .where(eq(upazilas.districtId, districtId))
    .orderBy(asc(upazilas.name));
}

export type AddressNames = {
  divisionName: string;
  districtName: string;
  upazilaName: string;
};

/**
 * Validates that the selected upazila belongs to the district, and the district
 * belongs to the division, returning the names snapshotted on the order.
 */
export async function getAddressNames(input: {
  divisionId: string;
  districtId: string;
  upazilaId: string;
}): Promise<AddressNames | null> {
  const [row] = await db
    .select({
      divisionName: divisions.name,
      districtName: districts.name,
      upazilaName: upazilas.name,
    })
    .from(districts)
    .innerJoin(divisions, eq(districts.divisionId, divisions.id))
    .innerJoin(upazilas, eq(upazilas.districtId, districts.id))
    .where(
      and(
        eq(districts.id, input.districtId),
        eq(districts.divisionId, input.divisionId),
        eq(upazilas.id, input.upazilaId),
      ),
    )
    .limit(1);

  return row ?? null;
}
