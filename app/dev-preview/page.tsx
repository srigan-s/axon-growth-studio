import { redirect } from "next/navigation";

export default function PreviewIndex(): never {
  redirect("/dev-preview/overview");
}
