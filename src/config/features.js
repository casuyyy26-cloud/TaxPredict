// Modules that are built but switched off. A switched-off module is hidden
// everywhere: no menu item, no address, no permission checkbox, no report.
// To turn one back on, set it to true here and FEATURE_<NAME>=1 on the API.
export const FEATURES = {
  fieldInspections: false,
};

// Page ids that belong to switched-off modules.
export const DISABLED_PAGES = [...(FEATURES.fieldInspections ? [] : ["inspections"])];
