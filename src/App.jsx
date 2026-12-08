import "./dark-mode.css";
import "./styles/ui.css";
import { useEffect } from "react";
import { BrowserRouter } from "react-router-dom";
import { invalidateData } from "./data/api";
import { AppProvider, useApp } from "./context/AppContext";
import { ThemeProvider } from "./context/ThemeContext";
import { FeedbackProvider } from "./components/ui/Feedback";
import LoginPage from "./pages/LoginPage";
import LguLayout from "./pages/lgu/LguLayout";
import Create_Signup_Visitor from "./pages/Visitor/Create_Signup_Visitor";
import Create_Signup_Admin from "./pages/Admin/Create_Signup_Admin";

const SCREEN_TITLES = {
  login: "Sign in · TaxPredict",
  signup: "Public Viewer · TaxPredict",
  adminSignup: "Manage Personnel · TaxPredict",
};

function Screens() {
  const { screen, currentUser } = useApp();

  // Signed-in pages set their own title in LguLayout.
  // Forget cached data when signed out, so the next account starts fresh.
  useEffect(() => {
    if (!currentUser) invalidateData();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) document.title = SCREEN_TITLES[screen] || SCREEN_TITLES.login;
  }, [screen, currentUser]);

  if (!currentUser && screen !== "signup" && screen !== "adminSignup") {
    return <LoginPage />;
  }

  switch (screen) {
    case "head_of_office":
    case "personnel":
    case "viewer":
    case "lgu":
    case "admin":
    case "guest":
      return <LguLayout />;
    case "adminSignup":
      return <Create_Signup_Admin />;
    case "signup":
      return <Create_Signup_Visitor />;
    default:
      return <LoginPage />;
  }
}

export default function App() {
  return (
    <ThemeProvider>
      <FeedbackProvider>
        <AppProvider>
          <BrowserRouter>
            <Screens />
          </BrowserRouter>
        </AppProvider>
      </FeedbackProvider>
    </ThemeProvider>
  );
}