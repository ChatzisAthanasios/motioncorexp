// The user's composition entry is injected by the Studio dev server as a virtual
// module (see src/index.ts → userEntryPlugin). It exists only at runtime, so declare
// it for the type-checker. Imported purely for its registerComposition() side effects.
declare module 'virtual:motioncore-user-entry';
