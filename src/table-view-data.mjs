// Only the plain view configuration and row ID arrays use this fast path.
// A miss delegates to Twenty's original comparator at the integration site.
export function samePlainViewData(left, right, depth = 0) {
  if (left === right) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || depth >= 32) return false

  const prototype = Object.getPrototypeOf(left)
  if (prototype !== Object.getPrototypeOf(right)) return false
  if (prototype !== Object.prototype && prototype !== Array.prototype && prototype !== null) return false
  if (Array.isArray(left) && left.length !== right.length) return false

  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(right, key) || !samePlainViewData(left[key], right[key], depth + 1)) return false
  }
  return true
}
