export const cleaningTitleKeywords = ["bersih", "clean", "cuci", "sanitasi", "disinfeksi", "vakum", "vacuum"];

const cleaningTitlePattern = new RegExp(cleaningTitleKeywords.join("|"), "i");

export function isCleaningServiceTitle(title) {
  return typeof title === "string" && cleaningTitlePattern.test(title);
}
