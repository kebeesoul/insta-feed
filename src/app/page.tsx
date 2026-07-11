import dynamic from "next/dynamic";

// The editor is a pure client app (canvas, drag, localStorage).
const Editor = dynamic(() => import("@/components/Editor"), { ssr: false });

export default function Page(): JSX.Element {
  return <Editor />;
}
