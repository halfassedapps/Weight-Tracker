// The GoatCounter site that visit counts are sent to, and read back from by
// the admin Visitors page. The site code is public (it's in every visitor's
// network requests); the read-only API token never lives in the repo, it's
// pasted into the Visitors page and kept in that browser's localStorage.
export const GOATCOUNTER_CODE = 'halfassedapps';
export const GOATCOUNTER_URL = `https://${GOATCOUNTER_CODE}.goatcounter.com`;
