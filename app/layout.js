import "./globals.css";
import AppNavigation from "./components/AppNavigation";
import CollapseOnVisit from "./components/CollapseOnVisit";

export const metadata = {
  title: "Dirty P Fantasy Football",
  description: "Dirty P Fantasy Football league history",

  icons: {
    icon: "/dirty-p-logo.png",
    apple: "/dirty-p-logo.png",
  },

  appleWebApp: {
    capable: true,
    title: "Dirty P",
    statusBarStyle: "default",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <CollapseOnVisit />
        <AppNavigation />
        {children}
      </body>
    </html>
  );
}
