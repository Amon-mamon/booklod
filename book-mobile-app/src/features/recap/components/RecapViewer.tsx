import { useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View, type AccessibilityActionEvent } from "react-native";
import { Image } from "expo-image";
import { Download, Share2 } from "lucide-react-native";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/providers/ToastProvider";
import { C, radius } from "@/theme";
import type { Recap, RecapSlide } from "@/types/booklod";
import { recapErrorMessage, useRecapSlides, type SlideImage } from "../hooks/useRecap";
import { saveToGallery, shareImage } from "../recap-files";
import { fitSlide } from "../slide-queue";

type Action = "save" | "share" | "save-all";

export function RecapViewer({ recap }: { recap: Recap }) {
  const showToast = useToast();
  const total = recap.slides.length;
  const [position, setPosition] = useState(0);
  const [page, setPage] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState<Action | null>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const current = recap.slides[position].index;
  const { images, retry } = useRecapSlides(recap, current);

  const uris = recap.slides.flatMap(({ index }) => {
    const image = images[index];
    return image?.status === "ready" ? [image.uri] : [];
  });
  const currentImage = images[current];
  const currentUri = currentImage?.status === "ready" ? currentImage.uri : null;
  const allReady = uris.length === total;
  const failed = recap.slides.some(({ index }) => images[index]?.status === "error");

  const goTo = (next: number) => {
    if (next >= 0 && next < total) scroller.current?.scrollTo({ x: next * page.width, animated: true });
  };
  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) =>
    goTo(position + (nativeEvent.actionName === "increment" ? 1 : -1));

  async function run(action: Action, work: () => Promise<void>) {
    setBusy(action);
    try {
      await work();
    } catch (error: unknown) {
      showToast(recapErrorMessage(error, action === "share" ? "Couldn't share. Please try again." : "Couldn't save to your photos. Please try again."), "error");
    } finally {
      setBusy(null);
    }
  }

  const save = (action: Action, files: string[], message: string) =>
    run(action, async () => {
      if ((await saveToGallery(files)) === "saved") showToast(message);
      else showToast("Allow Booklod to save photos in your phone's settings, then try again.", "error");
    });

  return (
    <View style={{ flex: 1 }}>
      <View
        style={styles.header}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Your Year in Books"
        accessibilityValue={{ text: `Slide ${position + 1} of ${total}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={onAccessibilityAction}
      >
        <AppText weight="semibold">Your Year in Books</AppText>
        <View style={styles.dots}>
          {recap.slides.map((slide, i) => (
            <View key={slide.index} style={[styles.dot, i === position && styles.dotActive]} />
          ))}
        </View>
        <AppText weight="semibold" style={styles.count}>
          {position + 1}/{total}
        </AppText>
      </View>

      <View style={{ flex: 1 }} onLayout={({ nativeEvent: { layout } }) => setPage({ width: layout.width, height: layout.height })}>
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={({ nativeEvent }) => {
            if (!page.width) return;
            const next = Math.round(nativeEvent.contentOffset.x / page.width);
            setPosition(Math.min(total - 1, Math.max(0, next)));
          }}
          // The screen was resized (tablet, foldable): stay on the same slide.
          onContentSizeChange={() => scroller.current?.scrollTo({ x: position * page.width, animated: false })}
        >
          {recap.slides.map((slide) => (
            <View key={slide.index} style={[styles.page, page]}>
              <Slide
                slide={slide}
                image={images[slide.index]}
                size={fitSlide(page.width - 32, page.height - 8)}
                onRetry={() => retry(slide.index)}
              />
            </View>
          ))}
        </ScrollView>
      </View>

      <View style={styles.actions}>
        <View style={styles.row}>
          <Button
            label="Download Image"
            icon={<Download size={16} color={C.white} />}
            onPress={() => currentUri && void save("save", [currentUri], "Image saved to your photos")}
            loading={busy === "save"}
            disabled={!currentUri || busy !== null}
            style={[styles.button, { flex: 3 }]}
          />
          <Button
            label="Share"
            variant="outline"
            icon={<Share2 size={16} color={C.navy} />}
            onPress={() => currentUri && void run("share", () => shareImage(currentUri))}
            loading={busy === "share"}
            disabled={!currentUri || busy !== null}
            style={[styles.button, { flex: 2 }]}
          />
        </View>
        <Button
          label={`Download all ${total}`}
          variant="outline"
          onPress={() => void save("save-all", uris, `All ${total} images saved to your photos`)}
          loading={busy === "save-all"}
          disabled={!allReady || busy !== null}
          style={{ minHeight: 44 }}
        />
        {/* Says why "Download all" is off. Keeps its height so the slide doesn't jump. */}
        <AppText size={12} style={styles.hint}>
          {allReady ? " " : failed ? "Some slides didn't load. Go to them to try again." : `${uris.length} of ${total} slides ready`}
        </AppText>
      </View>
    </View>
  );
}

interface SlideProps {
  slide: RecapSlide;
  image: SlideImage | undefined;
  size: { width: number; height: number };
  onRetry: () => void;
}

function Slide({ slide, image, size, onRetry }: SlideProps) {
  return (
    <View style={[styles.slide, size]}>
      {image?.status === "ready" ? (
        // Memory only: the default would leave a copy of a personal image in the disk cache.
        <Image
          source={{ uri: image.uri }}
          cachePolicy="memory"
          contentFit="contain"
          style={{ width: "100%", height: "100%" }}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${slide.title}. ${slide.alt}`}
        />
      ) : image ? (
        <View style={styles.message}>
          <AppText accessibilityRole="alert" color={C.danger} style={{ textAlign: "center" }}>
            {image.message}
          </AppText>
          <Button label="Try again" onPress={onRetry} pill style={{ minHeight: 44 }} />
        </View>
      ) : (
        <View style={styles.message}>
          <ActivityIndicator color={C.green} />
          <AppText size={12} style={{ textAlign: "center" }}>
            Creating your slide…
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Leaves room for the close button, which the screen draws on the left.
  header: { minHeight: 52, marginLeft: 56, paddingRight: 56, alignItems: "center", justifyContent: "center" },
  dots: { flexDirection: "row", gap: 6, marginTop: 6 },
  dot: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: C.muted },
  dotActive: { width: 16, backgroundColor: C.orange },
  count: { position: "absolute", right: 16 },
  page: { alignItems: "center", justifyContent: "center" },
  slide: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.white,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.tan,
    overflow: "hidden",
  },
  message: { alignItems: "center", gap: 12, padding: 16 },
  actions: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 8 },
  row: { flexDirection: "row", gap: 8 },
  button: { minHeight: 44, paddingHorizontal: 8 },
  hint: { textAlign: "center" },
});
