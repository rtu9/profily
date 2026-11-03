"use client";

import React from "react";

interface SafeMarkdownProps {
  content: string;
  className?: string;
}

/**
 * Validates whether a URL is safe to render in an anchor tag.
 * Rejects javascript:, data:, vbscript:, and file: schemes.
 */
function isSafeUrl(url: string): boolean {
  try {
    const trimmed = url.trim().toLowerCase();
    if (
      trimmed.startsWith("javascript:") ||
      trimmed.startsWith("data:") ||
      trimmed.startsWith("vbscript:")
    ) {
      return false;
    }
    // Must be http, https, or mailto
    return (
      trimmed.startsWith("https://") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("mailto:")
    );
  } catch {
    return false;
  }
}

/**
 * Parses inline markdown: bold, italic, code, links.
 * All text nodes are standard React strings, preventing any HTML/script injection.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const elements: React.ReactNode[] = [];
  let remaining = text;
  let idx = 0;

  // Regex for inline elements: code, links, bold, italic
  const inlineRegex = /(`[^`]+`)|(\[[^\]]+\]\([^)]+\))|(\*\*[^*]+\*\*)|(\*[^*]+\*)/;

  while (remaining.length > 0) {
    const match = remaining.match(inlineRegex);
    if (!match || match.index === undefined) {
      elements.push(<React.Fragment key={`${keyPrefix}-${idx++}`}>{remaining}</React.Fragment>);
      break;
    }

    // Text before match
    if (match.index > 0) {
      elements.push(
        <React.Fragment key={`${keyPrefix}-${idx++}`}>
          {remaining.slice(0, match.index)}
        </React.Fragment>,
      );
    }

    const matched = match[0];

    if (matched.startsWith("`") && matched.endsWith("`")) {
      // Inline code
      const codeContent = matched.slice(1, -1);
      elements.push(
        <code
          key={`${keyPrefix}-${idx++}`}
          className="bg-base-300 px-1 py-0.5 rounded text-xs font-mono"
        >
          {codeContent}
        </code>,
      );
    } else if (matched.startsWith("[") && matched.includes("](") && matched.endsWith(")")) {
      // Link
      const closeBracket = matched.indexOf("]");
      const linkText = matched.slice(1, closeBracket);
      const linkUrl = matched.slice(closeBracket + 2, -1);

      if (isSafeUrl(linkUrl)) {
        elements.push(
          <a
            key={`${keyPrefix}-${idx++}`}
            href={linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="link link-primary underline"
          >
            {linkText}
          </a>,
        );
      } else {
        // Unsafe url, render as plain text
        elements.push(
          <span key={`${keyPrefix}-${idx++}`} className="opacity-80">
            {linkText} ({linkUrl})
          </span>,
        );
      }
    } else if (matched.startsWith("**") && matched.endsWith("**")) {
      // Bold
      elements.push(<strong key={`${keyPrefix}-${idx++}`}>{matched.slice(2, -2)}</strong>);
    } else if (matched.startsWith("*") && matched.endsWith("*")) {
      // Italic
      elements.push(<em key={`${keyPrefix}-${idx++}`}>{matched.slice(1, -1)}</em>);
    }

    remaining = remaining.slice(match.index + matched.length);
  }

  return elements;
}

export function SafeMarkdown({ content, className = "" }: SafeMarkdownProps) {
  if (!content || !content.trim()) {
    return <p className={`italic opacity-50 text-sm ${className}`}>No content to display.</p>;
  }

  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockLines: string[] = [];
  let currentList: { type: "ul" | "ol"; items: string[] } | null = null;

  function flushList() {
    if (!currentList) return;
    const ListTag = currentList.type;
    const items = [...currentList.items];
    const listIndex = elements.length;
    elements.push(
      <ListTag
        key={`list-${listIndex}`}
        className={`my-2 pl-6 ${ListTag === "ul" ? "list-disc" : "list-decimal"} space-y-1 text-sm`}
      >
        {items.map((item, itemIdx) => (
          <li key={`item-${listIndex}-${itemIdx}`}>
            {renderInline(item, `list-${listIndex}-${itemIdx}`)}
          </li>
        ))}
      </ListTag>,
    );
    currentList = null;
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    // Code blocks
    if (trimmed.startsWith("```")) {
      if (inCodeBlock) {
        // End code block
        elements.push(
          <pre
            key={`code-${elements.length}`}
            className="bg-base-300 text-base-content p-3 rounded-lg overflow-x-auto text-xs font-mono my-2 border border-base-300"
          >
            <code>{codeBlockLines.join("\n")}</code>
          </pre>,
        );
        codeBlockLines = [];
        inCodeBlock = false;
      } else {
        flushList();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(rawLine);
      continue;
    }

    // Empty lines
    if (!trimmed) {
      flushList();
      continue;
    }

    // Headings
    if (trimmed.startsWith("# ")) {
      flushList();
      elements.push(
        <h1 key={`h1-${i}`} className="text-xl font-bold mt-4 mb-2 text-base-content">
          {renderInline(trimmed.slice(2), `h1-${i}`)}
        </h1>,
      );
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushList();
      elements.push(
        <h2 key={`h2-${i}`} className="text-lg font-bold mt-3 mb-1.5 text-base-content">
          {renderInline(trimmed.slice(3), `h2-${i}`)}
        </h2>,
      );
      continue;
    }

    if (trimmed.startsWith("### ")) {
      flushList();
      elements.push(
        <h3 key={`h3-${i}`} className="text-base font-semibold mt-2 mb-1 text-base-content">
          {renderInline(trimmed.slice(4), `h3-${i}`)}
        </h3>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      flushList();
      elements.push(
        <blockquote
          key={`quote-${i}`}
          className="border-l-4 border-primary pl-3 italic opacity-85 my-2 text-sm"
        >
          {renderInline(trimmed.slice(2), `quote-${i}`)}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      if (!currentList || currentList.type !== "ul") {
        flushList();
        currentList = { type: "ul", items: [] };
      }
      currentList.items.push(trimmed.slice(2));
      continue;
    }

    // Ordered list
    const olMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (olMatch?.[2]) {
      if (!currentList || currentList.type !== "ol") {
        flushList();
        currentList = { type: "ol", items: [] };
      }
      currentList.items.push(olMatch[2]);
      continue;
    }

    // Regular paragraph
    flushList();
    elements.push(
      <p key={`p-${i}`} className="my-1.5 text-sm leading-relaxed text-base-content">
        {renderInline(rawLine, `p-${i}`)}
      </p>,
    );
  }

  flushList();

  if (inCodeBlock && codeBlockLines.length > 0) {
    elements.push(
      <pre
        key={`code-${elements.length}`}
        className="bg-base-300 text-base-content p-3 rounded-lg overflow-x-auto text-xs font-mono my-2 border border-base-300"
      >
        <code>{codeBlockLines.join("\n")}</code>
      </pre>,
    );
  }

  return <div className={`safe-markdown space-y-1 ${className}`}>{elements}</div>;
}
