export function roundTransportationFee(distanceKm) {
  if (distanceKm <= 2) return 0;
  const beyond = distanceKm - 2;
  const rounded = beyond - Math.floor(beyond) >= 0.5
    ? Math.ceil(beyond)
    : Math.floor(beyond);
  return rounded * 2000;
}

export function calculateBaseTariff(area, basePrice = 12500, areaRate = 2500, increment = 500) {
  const raw = basePrice + (areaRate * area);
  return Math.ceil(raw / increment) * increment;
}

export function calculateAddonFee(addon, quantity) {
  const unitPrice = Number(addon.unitPrice);
  if (addon.additionalQuantity <= 0) return unitPrice * quantity;

  const additionalUnits = Math.max(0, quantity - addon.unitQuantity);
  const additionalGroups = Math.ceil(additionalUnits / addon.additionalQuantity);
  return unitPrice + (Number(addon.additionalPrice) * additionalGroups);
}
