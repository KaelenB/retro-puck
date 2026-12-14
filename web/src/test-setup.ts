import "@testing-library/jest-dom/vitest";

// jsdom has no layout, so no scrollIntoView.
Element.prototype.scrollIntoView = () => undefined;
