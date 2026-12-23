import { LastLibrary } from "@/components/library";
import { BriefLoading } from "@/components/new-book";

export default function NewBook() {
  return <LastLibrary to="/new" fallback={<BriefLoading />} />;
}
