export type CourierShipmentInput = {
  orderId: string;
  courierName: string;
  trackingCode?: string | null;
};

export type CourierShipmentResult = {
  courierName: string;
  trackingCode: string | null;
  handedOverAt: Date;
};

export interface CourierAdapter {
  readonly name: string;
  createShipment(input: CourierShipmentInput): Promise<CourierShipmentResult>;
}

/**
 * Manual courier flow for launch: staff type the courier and optional tracking
 * number. Provider adapters (Pathao, Steadfast, etc.) implement the same
 * interface later without changing the delivery service.
 */
export const manualCourierAdapter: CourierAdapter = {
  name: "manual",
  async createShipment(input) {
    return {
      courierName: input.courierName,
      trackingCode: input.trackingCode?.trim() || null,
      handedOverAt: new Date(),
    };
  },
};
