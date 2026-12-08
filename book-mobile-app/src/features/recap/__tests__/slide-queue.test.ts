import { fitSlide, slideFileName, slidesToLoad } from "../slide-queue";

const all = [1, 2, 3, 4, 5];
const queue = (current: number, settled: number[], loading: number[]) =>
  slidesToLoad({ all, current, settled: new Set(settled), loading: new Set(loading) });

describe("slidesToLoad", () => {
  it("loads the slide on screen first and alone", () => {
    expect(queue(1, [], [])).toEqual([1]);
    expect(queue(1, [], [1])).toEqual([]);
  });

  it("then loads the others, two at a time", () => {
    expect(queue(1, [1], [])).toEqual([2, 3]);
    expect(queue(1, [1, 2], [3])).toEqual([4]);
    expect(queue(1, [1], [2, 3])).toEqual([]);
    expect(queue(1, all, [])).toEqual([]);
  });

  it("starts a slide right away when the user swipes to it", () => {
    expect(queue(5, [1], [2, 3])).toEqual([5]);
  });

  it("loads a retried slide again, and only that one", () => {
    expect(queue(3, [1, 2, 4, 5], [])).toEqual([3]);
  });
});

it("names files by year and slide", () => {
  expect(slideFileName(2026, 1)).toBe("booklod-2026-year-in-books-1.png");
});

it.each([
  ["a tall phone", 358, 700, 358],
  ["a small phone", 288, 360, 202.5],
  ["before layout", -32, -8, 0],
])("fits a 9:16 slide on %s", (_name, width, height, expected) => {
  const size = fitSlide(width, height);
  expect(size.width).toBeCloseTo(expected);
  expect(size.height).toBeCloseTo((expected * 16) / 9);
});
