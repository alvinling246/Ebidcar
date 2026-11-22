export const needsListingReview = (car) =>
  ["pending_review", "rejected"].includes(car?.status)

// Records that predate moderation keep their existing published lifecycle.
export const isPublishedListing = (car) =>
  !!car &&
  !needsListingReview(car) &&
  (!car.moderation || car.moderation.status === "approved")

export const canViewListing = (car, user) =>
  isPublishedListing(car) ||
  (!!user && (car.managedBy === user.id || user.role === "admin"))
