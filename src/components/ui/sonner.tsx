import { Toaster as SonnerToaster, type ToasterProps } from 'sonner';

export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      theme="light"
      position="bottom-right"
      richColors
      toastOptions={{
        classNames: {
          toast: 'font-sans text-sm border-border shadow-md rounded-lg',
          description: 'text-muted-foreground text-xs',
        },
      }}
      {...props}
    />
  );
}
