import type { ComponentType, ReactElement, ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import MaskedViewNative from "@react-native-masked-view/masked-view";

/**
 * The one mask: its children show only where `maskElement` is opaque (a gradient from black to transparent fades them out). Fades made with a mask dissolve the content itself, so they
 * work over any background (a page wash, a solid bar); never paint a background-coloured gradient over content to fake a fade. `@react-native-masked-view/masked-view` (MIT, React Native Community);
 * the class types do not fit React 19's JSX, hence the cast.
 */
export const Masked = MaskedViewNative as unknown as ComponentType<{ style?: StyleProp<ViewStyle>; maskElement: ReactElement; children?: ReactNode }>;
