/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
  // Only used on the server, for the Excel export.
  serverExternalPackages: ["exceljs"],
};
