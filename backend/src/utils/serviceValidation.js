import { z } from "zod";
import { isCleaningServiceTitle } from "./cleaningScope.js";

const decimalNumber = z.coerce.number().min(0).max(100000000);
const serviceFields = z.object({
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(10).max(1200),
  scope: z.string().trim().min(10).max(1200),
  checklist: z.array(z.string().trim().min(2).max(200)).min(1).max(30),
  basePrice: decimalNumber.optional(),
  areaRate: decimalNumber.optional(),
  roundingIncrement: decimalNumber.min(1).optional(),
  estimatedMinutes: z.coerce.number().int().min(15).max(1440).optional(),
  isActive: z.boolean().optional(),
  categoryId: z.uuid({ message: "ID kategori tidak valid." }).optional()
});

function validateCleaningTitle(input, context) {
  if (input.title && !isCleaningServiceTitle(input.title)) {
    context.addIssue({ code: "custom", path: ["title"], message: "Nama layanan harus terkait pekerjaan kebersihan." });
  }
}

export const serviceInput = serviceFields.superRefine(validateCleaningTitle);
export const serviceUpdateInput = serviceFields.partial().superRefine(validateCleaningTitle);
