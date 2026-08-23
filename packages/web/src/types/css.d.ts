// Allow TypeScript to accept CSS file imports (handled by Next.js webpack)
declare module "*.css" {
  const styles: Record<string, string>;
  export default styles;
}
