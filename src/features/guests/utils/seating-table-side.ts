export function tableSideColors(
  side: string | null | undefined,
  isReserve = false,
  isReserveOpen = false,
) {
  if (isReserve) {
    return isReserveOpen
      ? {
          surface: "border-2 border-violet-500 bg-violet-200 text-violet-950 shadow-xs",
          card: "border-2 border-violet-400 bg-violet-50/90",
          label: "reserveTable",
        }
      : {
          surface: "border-2 border-dashed border-violet-400 bg-violet-100 text-violet-950",
          card: "border-2 border-dashed border-violet-300 bg-violet-50/70",
          label: "reserveTable",
        };
  }
  if (side === "GROOM")
    return { surface: "bg-[#b9ddf5]", card: "border-sky-300 bg-sky-50/60", label: "GROOM" };
  if (side === "BRIDE")
    return { surface: "bg-[#ffc4d2]", card: "border-pink-300 bg-pink-50/60", label: "BRIDE" };
  return { surface: "bg-stone-200", card: "border-stone-300 bg-white/60", label: "neutralSide" };
}
