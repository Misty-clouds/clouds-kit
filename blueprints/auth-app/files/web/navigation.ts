// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned.
// The sidebar links. Add one line when you add a screen, e.g. after
// `clouds-kit kit add documents --target web --set page=example`:
//   { href: "/documents", label: "Documents" },
export interface NavItem {
  href: string;
  label: string;
}

export const navigation: NavItem[] = [
  { href: "/", label: "Home" },
];
