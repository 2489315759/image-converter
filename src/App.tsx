import { TitleBar } from "./components/TitleBar";
import "./styles/tokens.css";

function App() {
  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <TitleBar />
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--color-text-tertiary)",
          fontSize: 14,
        }}
      >
        主区占位（M1 将接入拖拽区与转换功能）
      </div>
    </div>
  );
}

export default App;
