// Shared form choices and API validation data. Model prices stay on the server.
export const VEHICLE_MODELS = Object.freeze({
  Perodua: ["Myvi", "Axia", "Bezza", "Alza", "Aruz", "Ativa", "Viva", "Kelisa"],
  Proton: ["Saga", "X50", "X70", "Persona", "Iriz", "Exora", "Wira", "S70"],
  Honda: ["City", "Civic", "HR-V", "CR-V", "Jazz", "Accord", "BR-V"],
  Toyota: [
    "Vios",
    "Yaris",
    "Corolla Altis",
    "Corolla Cross",
    "Camry",
    "Harrier",
    "Avanza",
  ],
  Nissan: ["Almera", "X-Trail", "Grand Livina"],
  Mazda: ["Mazda2", "Mazda3", "CX-5"],
  Mitsubishi: ["ASX", "Outlander", "Xpander"],
  Hyundai: ["Elantra", "Tucson", "Sonata"],
})

export const MODEL_NAMES = Object.values(VEHICLE_MODELS).flat()

// Canonical location choices. Dataset coverage is checked separately per model.
export const MALAYSIAN_STATES = Object.freeze([
  "Johor",
  "Kedah",
  "Kelantan",
  "Kuala Lumpur",
  "Labuan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Penang",
  "Perak",
  "Perlis",
  "Putrajaya",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
])
