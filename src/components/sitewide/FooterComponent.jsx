import { Github } from "lucide-react";
import PropTypes from "prop-types";
import { Button } from "@/components/ui/button";

export default function FooterComponent({ children }) {
  return (
    <footer className="mt-auto w-full bg-transparent">
      <div className="flex items-center justify-between gap-2 px-1 py-4 text-xs text-muted-foreground">
        <p>brocktimetable.com © 2026</p>
        <div className="flex items-center gap-2 text-right">
          {children}
          <Button asChild variant="ghost" size="icon" className="shrink-0">
            <a
              href="https://github.com/BrockTimetable/BrockVisualTimetable"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View on GitHub"
            >
              <Github className="h-5 w-5" />
            </a>
          </Button>
        </div>
      </div>
    </footer>
  );
}

FooterComponent.propTypes = { children: PropTypes.node };
