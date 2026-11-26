import { toCsv, type CsvValue } from "@/lib/csv";
import type { ReportData } from "./service";

export function reportCsv(data: ReportData): {
  csv: string;
  filename: string;
} {
  const rows: CsvValue[][] = [
    ["Cholo Kini report"],
    ["From", data.range.from],
    ["To", data.range.to],
    ["Orders created", data.counts.created],
    ["Confirmed", data.counts.confirmed],
    ["Delivered", data.counts.delivered],
    ["Cancelled", data.counts.cancelled],
  ];

  if (data.revenue) {
    rows.push(
      ["Confirmed pipeline (BDT)", (data.revenue.confirmedPipelineMinor / 100).toFixed(2)],
      ["Delivered cash (BDT)", (data.revenue.deliveredCashMinor / 100).toFixed(2)],
      [
        "Average delivered order (BDT)",
        (data.revenue.averageDeliveredOrderMinor / 100).toFixed(2),
      ],
      ["Cancellation rate", `${(data.revenue.cancellationRate * 100).toFixed(2)}%`],
    );
  }

  rows.push([], ["Date", "Created", "Confirmed", "Delivered"]);
  for (const day of data.daily) {
    rows.push([day.date, day.created, day.confirmed, day.delivered]);
  }

  if (data.topProducts && data.topProducts.length > 0) {
    rows.push([], ["Top products", "SKU", "Qty", "Revenue (BDT)"]);
    for (const product of data.topProducts) {
      rows.push([
        product.productName,
        product.sku,
        product.qty,
        (product.revenueMinor / 100).toFixed(2),
      ]);
    }
  }

  if (data.cancellations && data.cancellations.length > 0) {
    rows.push([], ["Cancellation reason", "Count"]);
    for (const cancellation of data.cancellations) {
      rows.push([cancellation.reason, cancellation.count]);
    }
  }

  return {
    csv: toCsv(rows),
    filename: `cholo-kini-report-${data.range.from}_${data.range.to}.csv`,
  };
}
