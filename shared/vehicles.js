// Shared form choices and API validation data. Model prices stay on the server.
export const VEHICLE_MODELS = Object.freeze({
  Perodua: ["Myvi", "Axia", "Bezza"],
  Proton: ["Saga", "X50", "X70"],
  Honda: ["City", "Civic"],
  Toyota: ["Vios", "Yaris"],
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
