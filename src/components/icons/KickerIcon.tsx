import { cn } from "@/lib/utils"

const KickerIcon = ({ className }: { className?: string }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("lucide lucide-user", className)}
    >
      <circle cx="12" cy="8" r="4" fill="currentColor" />
      <path d="M12 12v1.5" />
      <path d="M2.5 22h19" strokeWidth="4" />
      <path d="M9 13.5h6l-1 8.5H10l-1-8.5z" fill="currentColor" />
    </svg>
  );
  
export default KickerIcon;
