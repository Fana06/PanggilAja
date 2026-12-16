import { z } from "zod";

export const bookingInput = z.object({
  serviceId: z.uuid(),
  serviceAddress: z.string().trim().min(5).max(300),
  serviceCity: z.string().trim().min(2).max(80),
  notes: z.string().trim().max(1000).optional().nullable(),
  scheduledAt: z.string().datetime({ offset: true }),
  roomLength: z.number().min(1).max(100),
  roomWidth: z.number().min(1).max(100),
  transportationDistance: z.number().min(0).max(1000),
  genderPreference: z.enum(["ANY", "MALE", "FEMALE"]),
  photoPermission: z.boolean(),
  approved: z.literal(true),
  addons: z.array(z.object({
    key: z.string().trim().min(2).max(80),
    quantity: z.coerce.number().int().min(1).max(100)
  })).max(30).refine(
    (addons) => new Set(addons.map((addon) => addon.key)).size === addons.length,
    "Add-on tidak boleh dipilih lebih dari satu kali."
  )
}).strict();
