import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ClonedVoiceManager } from "../ClonedVoiceManager";

// Mock ttsService
vi.mock("../../services/ttsService", () => ({
  ttsService: {
    getClonedVoices: vi.fn().mockResolvedValue([]),
  },
}));

describe("ClonedVoiceManager", () => {
  it("renders without crashing", () => {
    render(<ClonedVoiceManager />);
    expect(screen.getByText(/已克隆的声音/i)).toBeInTheDocument();
  });

  it("loads cloned voices on mount", async () => {
    render(<ClonedVoiceManager />);
    // 验证加载状态或空列表提示
    await waitFor(() => {
      expect(screen.getByText(/暂无克隆的声音/i)).toBeInTheDocument();
    });
  });
});
