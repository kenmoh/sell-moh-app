import { NativeTabs } from "expo-router/native-tabs";
import { useColorScheme } from "react-native";

import { Colors } from "@/constants/theme";
import { usePathname, useSegments } from "expo-router";
import { useMemo } from "react";

const staticPathList = [
  "/scan*",
  "/report*",
  "/accounting*",
  "/customers",
  "/notifications",
  "/store",
  "/organization",
  "/discounts",
  "/staff-roles",
  "/add-product",
  "/ai",
  "/profile",
  "/tenant-activity-logs",
  "/open-carts",
  "/billing",
  "/tips-settlements",
  "/tips",
];

// literal segment patterns, matched against useSegments()
const dynamicSegmentList = [
  ["(document)", "[id]"],
  ["(orders)", "[id]"],
  ["(more)", "[storeId]"],
  ["(more)", "inventory", "[id]"],
  ["(more)", "open-carts", "[id]"],
  ["(sales)",  "[id]"],
];

function patternToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+?^${}()|\\]/g, "\\$&")
    .replace(/\*$/, ".*")
    .replace(/\[[^\]]+\]/g, "[^/]+");
  return new RegExp(`^${escaped}$`);
}

export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];

  const pathname = usePathname();
  const segments = useSegments();

  const compiledStaticPatterns = useMemo(
    () => staticPathList.map((p) => patternToRegex(p)),
    [],
  );

  const shouldHideTabBar = useMemo(() => {
    const matchesStatic = compiledStaticPatterns.some((re) =>
      re.test(pathname),
    );

    const matchesDynamic = dynamicSegmentList.some((patternSegs) => {
      if (patternSegs.length > segments.length) return false;
      // check the tail of `segments` matches `patternSegs`
      const tail = segments.slice(segments.length - patternSegs.length);
      return patternSegs.every((seg, i) => tail[i] === seg);
    });

    return matchesStatic || matchesDynamic;
  }, [pathname, segments, compiledStaticPatterns]);

  return (
    <NativeTabs
      hidden={shouldHideTabBar}
      backgroundColor={colors.background}
      indicatorColor={colors.backgroundElement}
      labelStyle={{ selected: { color: colors.text } }}
      rippleColor={colors.backgroundElement}
      labelVisibilityMode="labeled"
    >
      <NativeTabs.Trigger name="(pos)">
        <NativeTabs.Trigger.Label>Storefront</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="cart.fill" md={"home"} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(sales)">
        <NativeTabs.Trigger.Label>Sales</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet" md={"lists"} />
      </NativeTabs.Trigger>
      {/* <NativeTabs.Trigger name="(dashboard)">
        <NativeTabs.Trigger.Label hidden>Dashboard</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar.fill" md={"bar_chart"} />
      </NativeTabs.Trigger> */}
      <NativeTabs.Trigger name="(document)">
        <NativeTabs.Trigger.Label>Documents</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="document" md={"edit_document"} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(more)">
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.clipboard" md={"more_vert"} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
