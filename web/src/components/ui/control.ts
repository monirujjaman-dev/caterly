/** Control styling shared by Input, Textarea and NativeSelect (DESIGN.md "Inputs / Fields"). */
export const controlClass = [
  'w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-foreground',
  'transition-[border-color,box-shadow] duration-150 ease-out',
  'placeholder:text-subtle focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
  'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
  'aria-invalid:border-destructive aria-invalid:shadow-[inset_0_0_0_1px_var(--destructive)]',
].join(' ');
