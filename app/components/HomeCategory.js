// Collapsible sections are always initially closed. Native details handles manual toggles.
export default function HomeCategory({ category, className = "", children, defaultOpen, id, preferenceScope, resetOnParentClose, startCollapsed, open, ...props }) {
  return (
    <details {...props} id={id} className={`${className} dp-home-category`}>
      {children}
    </details>
  );
}
