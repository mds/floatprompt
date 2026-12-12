// A stylesheet imported as its text (the build's ?raw loader, and Vite's in the tests).
declare module "*.css?raw" {
  const text: string
  export default text
}
