export const MARKET_SOURCES = Object.freeze([
  { id: "mudah", name: "Mudah.my", hosts: ["www.mudah.my", "mudah.my"] },
  {
    id: "carlist",
    name: "Carlist.my",
    hosts: ["www.carlist.my", "carlist.my"],
  },
  { id: "carro", name: "Carro", hosts: ["carro.co", "www.carro.co"] },
])

export function marketSearchUrl(source, { brand = "", model = "", year = "" }) {
  const query = [year, brand, model].filter(Boolean).join(" ")
  const slug = (value) =>
    encodeURIComponent(value.trim().toLowerCase().replace(/\s+/g, "-"))
  if (source === "mudah")
    return `https://www.mudah.my/malaysia/used-cars-for-sale?q=${encodeURIComponent(query)}`
  if (source === "carlist")
    return `https://www.carlist.my/used-cars-for-sale/${slug(brand)}/${slug(model)}/year-${encodeURIComponent(year)}/malaysia`
  return `https://carro.co/my/en?query=${encodeURIComponent(query)}`
}
