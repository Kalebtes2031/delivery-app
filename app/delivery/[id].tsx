import BackButton from "@/components/BackButton";
import SlideToConfirm from "@/components/SlideToConfirm";
import {
    NEXT_ACTION,
    STATUS_CONFIG,
    STATUS_ORDER,
} from "@/constants/deliveryConstants";
import { useDelivery } from "@/context/DeliveryContext";
import { useAppTheme } from "@/context/ThemeContext";
import { updateDeliveryStatus } from "@/services/api";
import {
    FontAwesome6,
    Ionicons,
    MaterialCommunityIcons,
    MaterialIcons
} from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
    ActivityIndicator,
    Dimensions,
    Image,
    Linking,
    Modal,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import {
    SafeAreaView,
    useSafeAreaInsets,
} from "react-native-safe-area-context";
import Toast from "react-native-toast-message";

const { width } = Dimensions.get("window");

export default function DeliveryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, isDark } = useAppTheme();
  const { getDeliveryById, advanceStatus } = useDelivery();
  const [delivery, setDelivery] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  // ── Decline State ──
  const [declineModalVisible, setDeclineModalVisible] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);

  const { t, i18n } = useTranslation("driverOrders");
  const isAmharic = i18n.language?.startsWith("am");
  const insets = useSafeAreaInsets();

  // ─── Dark-mode aware design tokens ───────────────────────────────
  const brand = isDark ? "#6750A4" : "#6750A4";
  const surfaceMuted = isDark ? "#1A1A1A" : "#F1F5F9";
  const itemBorder = isDark ? "#222222" : "#F1F5F9";
  const lightBorder = isDark ? "#2A2A2A" : "#E2E8F0";

  const vendorStatusColors: Record<string, { bg: string; text: string }> = {
    pending: {
      bg: isDark ? "#3D2A1A" : "#FFF7ED",
      text: isDark ? "#FDBA74" : "#EA580C",
    },
    contacted: {
      bg: isDark ? "#1E3A5F" : "#EFF6FF",
      text: isDark ? "#93C5FD" : "#2563EB",
    },
    confirmed: {
      bg: isDark ? "#1E3A5F" : "#EFF6FF",
      text: isDark ? "#93C5FD" : "#2563EB",
    },
    processing: {
      bg: isDark ? "#2A1F3D" : "#FAF5FF",
      text: isDark ? "#6750A4" : "#6750A4",
    },
    shipped: {
      bg: isDark ? "#1A3D2A" : "#F0FDF4",
      text: isDark ? "#86EFAC" : "#16A34A",
    },
    fulfilled: { bg: "#16A34A", text: "#FFFFFF" },
    cancelled: {
      bg: isDark ? "#3D1A1A" : "#FEF2F2",
      text: isDark ? "#FCA5A5" : "#DC2626",
    },
    failed: {
      bg: isDark ? "#3D1A1A" : "#FEF2F2",
      text: isDark ? "#FCA5A5" : "#DC2626",
    },
  };

  const getLocalName = (
    defaultName: string | undefined,
    amField?: string | null,
    nestedObj?: { name_am?: string; name?: string } | null,
  ): string => {
    if (!isAmharic) return defaultName || "";
    if (amField) return amField;
    if (nestedObj?.name_am) return nestedObj.name_am;
    return defaultName || "";
  };

  useFocusEffect(
    React.useCallback(() => {
      fetchDelivery();
    }, [id]),
  );

  const fetchDelivery = async () => {
    const numericId = Number(id);
    if (!id || Number.isNaN(numericId)) {
      setLoading(false);
      Toast.show({
        type: "error",
        text1: t("errorTitle"),
        text2: t("couldNotLoadDelivery"),
      });
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/(tabs)/orders");
      }
      return;
    }

    try {
      const data = await getDeliveryById(numericId);
      setDelivery(data);
    } catch (error) {
      Toast.show({
        type: "error",
        text1: t("errorTitle"),
        text2: t("couldNotLoadDelivery"),
      });
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace("/(tabs)/orders");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async () => {
    if (!delivery) return;
    const action = NEXT_ACTION[delivery.status];
    if (!action) return;

    setUpdating(true);
    try {
      const updated = await advanceStatus(delivery.id, action.next);
      setDelivery(updated);
      if (action.next === "delivered") router.back();
    } catch (error: any) {
      Toast.show({
        type: "error",
        text1: t("errorTitle"),
        text2: error.response?.data?.error || t("updateFailed"),
      });
    } finally {
      setUpdating(false);
    }
  };

  // ── Decline Handler ──
  const confirmDecline = async () => {
    if (!delivery) return;
    try {
      setIsDeclining(true);

      await updateDeliveryStatus(
        delivery.id,
        "declined",
        "Declined by driver",
        "declined",
      );

      Toast.show({
        type: "success",
        text1: t("declineSuccessTitle"),
        text2: t("declineSuccessMessage"),
      });

      setDeclineModalVisible(false);
      router.back();
    } catch (error: any) {
      console.error("Failed to decline order:", error);
      Toast.show({
        type: "error",
        text1: t("declineFailedTitle"),
        text2: error.response?.data?.detail || t("declineFailedMessage"),
      });
    } finally {
      setIsDeclining(false);
    }
  };

  if (loading)
    return (
      <View
        style={[styles.loaderContainer, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator size="large" color={brand} />
      </View>
    );

  if (!delivery) return null;
  const action = NEXT_ACTION[delivery.status];

  const isDeclined = delivery?.status === "declined";
  const isExpired = delivery?.status === "expired";
  const isOrderFailed =
    delivery?.status === "failed" ||
    delivery?.vendor_order_detail?.status?.toLowerCase?.() === "cancelled" ||
    delivery?.vendor_order_detail?.status?.toLowerCase?.() === "rejected";

  const effectiveStatus =
    isDeclined || isExpired
      ? "pending"
      : isOrderFailed
        ? "delivered"
        : delivery.status;

  const currentIndex = STATUS_ORDER.indexOf(effectiveStatus.toLowerCase());
  const hasBottomActions =
    delivery.status !== "delivered" &&
    !isDeclined &&
    !isExpired &&
    !isOrderFailed &&
    Boolean(action);
  const orderDetail = delivery.vendor_order_detail;

  const canDecline = delivery.status === "pending";

  const companyName = isAmharic
    ? orderDetail?.company?.name_am || delivery?.company_name || t("vendor")
    : delivery?.company_name || orderDetail?.company?.name || t("vendor");

  const customerDefault = delivery.customer_name || t("customer");
  const customerAmField = (delivery as any).customer_name_am;
  const customerNested = (delivery as any).customer;
  const customerName =
    getLocalName(customerDefault, customerAmField, customerNested) ||
    customerDefault;

  const subCategoryDefault = orderDetail?.company?.sub_category_name || "";
  const subCategoryAm = (orderDetail?.company as any)?.sub_category_name_am;
  const subCategoryName =
    isAmharic && subCategoryAm ? subCategoryAm : subCategoryDefault;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" />

      {/* --- HERO HEADER --- */}
      <View
        style={[styles.heroSection, { height: hasBottomActions ? 250 : 300 }]}
      >
        <Image
          source={require("@/assets/images/order.jpg")}
          style={styles.heroBg}
        />
        <View style={styles.heroOverlay} />
        <SafeAreaView>
          <View style={styles.topNav}>
          <BackButton />
            <View style={styles.headerInfo}>
              <Text style={styles.heroOrderTitle}>
                {t("orderNumber", {
                  id: `${delivery?.vendor_order_detail?.master_order_id}-${delivery?.vendor_order}`,
                })}
              </Text>
            </View>
            <View></View>
          </View>
        </SafeAreaView>
        <View
          style={[
            styles.headerInfo,
            {
              position: "absolute",
              bottom: 50,
              left: 20,
              backgroundColor: isDeclined
                ? isDark
                  ? "#3D1A1A"
                  : "#FEF2F2"
                : isExpired
                  ? isDark
                    ? "#3D2A1A"
                    : "#FFFBEB"
                  : vendorStatusColors[orderDetail?.status]?.bg ||
                    (isDark ? "#3D1A1A" : "#FEF2F2"),
              borderRadius: 20,
              paddingHorizontal: 10,
              paddingVertical: 4,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              zIndex: 1000,
              borderWidth: 1,
              borderColor: isDeclined
                ? isDark
                  ? "#5C2626"
                  : "#FECACA"
                : isExpired
                  ? isDark
                    ? "#5C3D20"
                    : "#FDE68A"
                  : isDark
                    ? "#333333"
                    : "transparent",
            },
          ]}
        >
          <Text
            style={{
              color: isDeclined
                ? isDark
                  ? "#FCA5A5"
                  : "#DC2626"
                : isExpired
                  ? isDark
                    ? "#FCD34D"
                    : "#D97706"
                  : vendorStatusColors[orderDetail?.status]?.text ||
                    (isDark ? "#FCA5A5" : "#DC2626"),
              fontSize: 12,
              fontWeight: "bold",
              textTransform: "uppercase",
            }}
          >
            {String(
              isDeclined
                ? t("status.declined", "Declined")
                : isExpired
                  ? t("status.expired", "Expired")
                  : t(
                      `orderStatus.${orderDetail?.status}`,
                      orderDetail?.status || "",
                    ),
            )}
          </Text>
        </View>
      </View>

      <ScrollView
        style={[styles.contentScroll, { backgroundColor: colors.background }]}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: 20,
          paddingBottom: hasBottomActions
            ? 140 + insets.bottom
            : 20 + insets.bottom,
        }}
      >
        {/* --- STATUS PIPELINE --- */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.progressContainer}>
            {STATUS_ORDER.map((status, index) => {
              const isCompleted = index < currentIndex;
              const isCurrent = index === currentIndex;
              const isFuture = index > currentIndex;
              const isDeliveredCurrent = isCurrent && status === "delivered";

              const isStepDeclined = isCurrent && index === 0 && isDeclined;
              const isStepExpired = isCurrent && index === 0 && isExpired;
              const isStepFailed = isDeliveredCurrent && isOrderFailed;

              return (
                <View key={status} style={styles.stepWrapper}>
                  <View style={styles.nodeZone}>
                    {index !== 0 && (
                      <View
                        style={[
                          styles.progressLine,
                          {
                            backgroundColor: isCompleted
                              ? "#16A34A"
                              : isDark
                                ? "#333333"
                                : "#E5E7EB",
                            left: "-50%",
                            right: "50%",
                          },
                        ]}
                      />
                    )}
                    <View
                      style={[
                        styles.stepIndicator,
                        { backgroundColor: isDark ? "#1A1A1A" : "#fff" }, // Neutral bg for future steps in dark
                        isCompleted && styles.indicatorCompleted,
                        isCurrent &&
                          (isStepDeclined
                            ? styles.indicatorFailed
                            : isStepExpired
                              ? styles.indicatorExpired
                              : isStepFailed
                                ? styles.indicatorFailed
                                : isDeliveredCurrent
                                  ? styles.indicatorCompleted
                                  : styles.indicatorCurrent),
                        isFuture && [
                          styles.indicatorFuture,
                          {
                            borderColor: isDark ? "#333333" : "#E5E7EB",
                            backgroundColor: isDark ? "#1A1A1A" : "#F9FAFB",
                          },
                        ],
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={
                          (isCompleted
                            ? "check-bold"
                            : isStepDeclined
                              ? "close-circle"
                              : isStepExpired
                                ? "clock-alert-outline"
                                : isStepFailed
                                  ? "close-circle"
                                  : STATUS_CONFIG[status]?.icon ||
                                    "circle-outline") as any
                        }
                        size={isCurrent ? 16 : 12}
                        color={
                          isFuture
                            ? isDark
                              ? "#666666"
                              : "#9CA3AF"
                            : isStepDeclined || isStepExpired || isStepFailed
                              ? "#FFFFFF"
                              : "#fff"
                        }
                      />
                      {isCurrent && (
                        <View
                          style={[
                            styles.pulseRing,
                            isStepDeclined
                              ? styles.pulseRingFailed
                              : isStepExpired
                                ? styles.pulseRingExpired
                                : isStepFailed
                                  ? styles.pulseRingFailed
                                  : isDeliveredCurrent
                                    ? styles.pulseRingCompleted
                                    : null,
                          ]}
                        />
                      )}
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.stepLabel,
                      { color: isDark ? colors.textMuted : "#94A3B8" },
                      isCurrent && {
                        color: isStepDeclined
                          ? isDark
                            ? "#FCA5A5"
                            : "#DC2626"
                          : isStepExpired
                            ? isDark
                              ? "#FCD34D"
                              : "#D97706"
                            : isStepFailed
                              ? isDark
                                ? "#FCA5A5"
                                : "#DC2626"
                              : isDeliveredCurrent
                                ? isDark
                                  ? "#86EFAC"
                                  : "#16A34A"
                                : "#F59E0B",
                        fontWeight: "900",
                      },
                    ]}
                  >
                    {isStepDeclined
                      ? t("status.declined", "Declined")
                      : isStepExpired
                        ? t("status.expired", "Expired")
                        : isStepFailed
                          ? t("status.failed", "Failed")
                          : status === "out_for_delivery"
                            ? t("status.inTransit")
                            : status === "pending"
                              ? t("status.assigned")
                              : status === "delivered"
                                ? t("status.completed")
                                : t(`status.${status}`)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* --- NEW: DECLINE BUTTON SECTION --- */}
        {canDecline && (
          <TouchableOpacity
            style={[
              styles.declineBtn,
              {
                backgroundColor: isDark ? "#3D1A1A" : "#FEF2F2",
                borderColor: isDark ? "#5C2626" : "#FECACA",
              },
            ]}
            onPress={() => setDeclineModalVisible(true)}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name="close-circle-outline"
              size={20}
              color={isDark ? "#FCA5A5" : "#DC2626"}
            />
            <Text
              style={[
                styles.declineBtnText,
                { color: isDark ? "#FCA5A5" : "#DC2626" },
              ]}
            >
              {t("declineAssignment")}
            </Text>
          </TouchableOpacity>
        )}

        {/* --- VENDOR & CUSTOMER CARDS --- */}
        <View style={styles.dualCardRow}>
          <View
            style={[
              styles.miniCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth: isDark ? 1 : 0,
              },
              { borderLeftColor: brand, borderLeftWidth: 4 },
            ]}
          >
            <Text style={[styles.miniLabel, { color: colors.textMuted }]}>
              {t("pickupFrom")}
            </Text>
            <Text
              style={[styles.miniTitle, { color: colors.text }]}
              numberOfLines={1}
            >
              {companyName}
            </Text>
            <TouchableOpacity
              style={[
                styles.miniAction,
                { backgroundColor: isDark ? "#1A1A1A" : "#6750A4" },
              ]}
            >
              <Text style={[styles.miniActionText, { color: brand }]}>
                {isAmharic
                  ? t("store")
                  : delivery.vendor_order_detail.company.business_type}
              </Text>
            </TouchableOpacity>
          </View>
          <View
            style={[
              styles.miniCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth: isDark ? 1 : 0,
              },
              {
                borderLeftColor: "#10B981",
                borderLeftWidth: 4,
                position: "relative",
              },
            ]}
          >
            <Text style={[styles.miniLabel, { color: colors.textMuted }]}>
              {t("deliverTo")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-start",
                alignItems: "center",
                gap: 12,
              }}
            >
              {delivery.customer_image ? (
                <Image
                  source={{ uri: delivery.customer_image }}
                  style={styles.customerImage}
                />
              ) : (
                <View
                  style={[
                    styles.customerImage,
                    { backgroundColor: isDark ? "#1A1A1A" : "transparent" },
                  ]}
                >
                  <MaterialIcons name="person" size={24} color="#10B981" />
                </View>
              )}
              <Text
                style={[styles.miniTitle, { color: colors.text }]}
                numberOfLines={1}
              >
                {customerName}
              </Text>
            </View>
            <View style={{ position: "absolute", bottom: 8, right: 8 }}>
              <TouchableOpacity
                style={[
                  styles.miniAction,
                  {
                    backgroundColor: "#13a132ff",
                    paddingVertical: 8,
                    paddingHorizontal: 8,
                    borderRadius: 144,
                  },
                ]}
                onPress={() =>
                  Linking.openURL(`tel:${delivery.customer_phone}`)
                }
              >
                <Ionicons name="call" size={14} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* --- DELIVERY DESTINATION & SPECIFIC ADDRESS CARD --- */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="location" size={14} color="#67504" />
              <Text style={[styles.cardLabel, { color: colors.textMuted }]}>
                {t("deliveryDestination", "DELIVERY DESTINATION")}
              </Text>
            </View>
            {/* {delivery.customer_lat && delivery.customer_lon && (
              <TouchableOpacity
                onPress={() => {
                  const url = `https://www.google.com/maps/dir/?api=1&destination=${delivery.customer_lat},${delivery.customer_lon}`;
                  Linking.openURL(url);
                }}
                style={[
                  styles.categoryBadge,
                  { backgroundColor: isDark ? "#1A1A1A" : "#ECFDF5" },
                ]}
              >
                <Text style={[styles.categoryText, { color: "#10B981" }]}>
                  {t("openInMaps", "Maps ↗")}
                </Text>
              </TouchableOpacity>
            )} */}
          </View>

          {/* General Area */}
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              color: colors.text,
              marginBottom: 8,
            }}
          >
            {delivery.customer_neighborhood ||
              delivery.customer_address ||
              t("customerLocation", "Customer Location")}
          </Text>

          {/* Specific Address / House Number callout box */}
          <View
            style={{
              backgroundColor: isDark
                ? (delivery.customer_house_number ? "#1C2E24" : "#1A1A1A")
                : (delivery.customer_house_number ? "#F0FDF4" : "#F8FAFC"),
              borderColor: isDark
                ? (delivery.customer_house_number ? "#10B981" : "#333")
                : (delivery.customer_house_number ? "#A7F3D0" : "#E2E8F0"),
              borderWidth: 1,
              borderRadius: 14,
              padding: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: delivery.customer_house_number
                  ? (isDark ? "#064E3B" : "#DCFCE7")
                  : (isDark ? "#2A2A2A" : "#F1F5F9"),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons
                name="home"
                size={16}
                color={delivery.customer_house_number ? "#10B981" : colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "700",
                  color: delivery.customer_house_number
                    ? (isDark ? "#6EE7B7" : "#047857")
                    : colors.textMuted,
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                }}
              >
                {t("specificAddress", "Specific Address / House No.")}
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: delivery.customer_house_number
                    ? colors.text
                    : colors.textMuted,
                  marginTop: 2,
                }}
              >
                {delivery.customer_house_number ||
                  t("noSpecificAddress", "Not specified (rely on GPS pin)")}
              </Text>
            </View>
          </View>
        </View>

        {/* --- ITEM LIST --- */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardLabel, { color: colors.textMuted }]}>
              {t("orderItems", { count: orderDetail?.items?.length || 0 })}
            </Text>
            <View
              style={[
                styles.categoryBadge,
                { backgroundColor: isDark ? "#1A1A1A" : "#F1F5F9" },
              ]}
            >
              <Text style={[styles.categoryText, { color: colors.textMuted }]}>
                {subCategoryName}
              </Text>
            </View>
          </View>

          {orderDetail?.items?.map((item: any, index: number) => (
            <View
              key={item.id}
              style={[
                styles.itemRow,
                { borderBottomColor: itemBorder },
                index === orderDetail.items.length - 1 && {
                  borderBottomWidth: 0,
                },
              ]}
            >
              <Image
                source={{
                  uri:
                    item.product_image ||
                    "https://images.unsplash.com/photo-1509440159596-0249088772ff?q=80&w=200&auto=format&fit=crop",
                }}
                style={[
                  styles.itemImage,
                  { backgroundColor: isDark ? "#1A1A1A" : "#F8FAFC" },
                ]}
              />
              <View style={styles.itemInfo}>
                <Text style={[styles.itemTitle, { color: colors.text }]}>
                  {item.title}
                </Text>
                <View style={styles.itemPriceRow}>
                  <Text style={[styles.itemQty, { color: brand }]}>
                    {t("qty")}: {item.qty}
                  </Text>
                  <Text style={[styles.itemPrice, { color: colors.text }]}>
                    {item.unit_price} {orderDetail?.tax_invoice?.currency}
                  </Text>
                </View>
              </View>
            </View>
          ))}

          {/* --- BILLING SUMMARY --- */}
          <View style={[styles.billingSection, { borderTopColor: itemBorder }]}>
            <View style={styles.billingRow}>
              <Text style={[styles.billingText, { color: colors.textMuted }]}>
                {t("subtotal")}
              </Text>
              <Text style={[styles.billingValue, { color: colors.text }]}>
                {orderDetail?.subtotal} {orderDetail?.tax_invoice?.currency}
              </Text>
            </View>
            <View style={styles.billingRow}>
              <Text style={[styles.billingText, { color: colors.textMuted }]}>
                {t("deliveryFee")}
              </Text>
              <Text style={[styles.billingValue, { color: colors.text }]}>
                {orderDetail?.delivery_fee ?? delivery?.delivery_fee ?? "0.00"}{" "}
                {orderDetail?.tax_invoice?.currency}
              </Text>
            </View>
            <View style={[styles.billingRow, styles.totalRow]}>
              <Text style={[styles.totalText, { color: colors.text }]}>
                {t("totalAmount")}
              </Text>
              <Text style={[styles.totalValue, { color: brand }]}>
                {orderDetail?.amount} {orderDetail?.tax_invoice?.currency}
              </Text>
            </View>
          </View>
        </View>

        {!hasBottomActions && <View style={{ height: insets.bottom + 20 }} />}
      </ScrollView>

      {/* --- FLOATING TRACKING BUTTON --- */}
      {["out_for_delivery", "pending"].includes(delivery.status) && (
        <TouchableOpacity
          onPress={() => {
            const isPending = delivery.status === "pending";
            const url = isPending
              ? `/delivery/tracking?id=${delivery.id}&order_id=${delivery.vendor_order}&viewOnly=true`
              : `/delivery/tracking?id=${delivery.id}&order_id=${delivery.vendor_order}`;
            router.push(url);
          }}
          style={[
            styles.trackingFloatingBtn,
            {
              bottom: 120 + insets.bottom,
              backgroundColor: brand,
              shadowColor: isDark ? "transparent" : "#6750A4",
            },
          ]}
        >
          <FontAwesome6
            name="route"
            size={18}
            color={isDark ? "#ffff" : "#fff"}
          />
          <Text
            style={[
              styles.trackingFloatingText,
              { color: isDark ? "#ffff" : "#fff" },
            ]}
          >
            {delivery.status === "pending"
              ? t("viewDirection")
              : t("trackOrder")}
          </Text>
        </TouchableOpacity>
      )}

      {/* --- BOTTOM ACTION HUB --- */}
      {hasBottomActions && (
        <View
          style={[
            styles.bottomHub,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              borderTopWidth: isDark ? 1 : 0,
              paddingBottom: 20 + insets.bottom,
              paddingTop: 20,
            },
          ]}
        >
          {action && (
            <SlideToConfirm
              label={t(`actions.${delivery.status}`)}
              color={action.color}
              icon={action.icon}
              onConfirm={handleStatusUpdate}
              isLoading={updating}
            />
          )}
        </View>
      )}

      {/* --- DECLINE CONFIRMATION MODAL --- */}
      <Modal
        visible={declineModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDeclineModalVisible(false)}
      >
        <View
          style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth: isDark ? 1 : 0,
              },
            ]}
          >
            <View
              style={[
                styles.modalIconWrapper,
                { backgroundColor: isDark ? "#3D1A1A" : "#FEF2F2" },
              ]}
            >
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={32}
                color={isDark ? "#FCA5A5" : "#DC2626"}
              />
            </View>

            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {t("declineModalTitle")}
            </Text>
            <Text style={[styles.modalMessage, { color: colors.textMuted }]}>
              {t("declineModalMessage")}
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalCancelBtn,
                  {
                    backgroundColor: isDark ? "#1A1A1A" : "#F1F5F9",
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => setDeclineModalVisible(false)}
                disabled={isDeclining}
              >
                <Text style={[styles.modalCancelText, { color: colors.text }]}>
                  {t("cancel")}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.modalConfirmBtn,
                  { backgroundColor: isDark ? "#B91C1C" : "#DC2626" },
                ]}
                onPress={confirmDecline}
                disabled={isDeclining}
              >
                {isDeclining ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalConfirmText}>{t("yesDecline")}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  loaderContainer: { flex: 1, justifyContent: "center", alignItems: "center" },

  // Hero Section
  heroSection: { position: "relative" },
  heroBg: { width: "100%", height: "100%", position: "absolute" },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  topNav: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  glassCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#6750A4",
  },
  headerInfo: { alignItems: "center" },
  heroOrderTitle: { color: "#fff", fontSize: 18, fontWeight: "900" },
  heroInvoiceTitle: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },

  contentScroll: {
    marginTop: -35,
    borderTopLeftRadius: 35,
    borderTopRightRadius: 35,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 16,
    position: "relative",
  },

  // Card System
  card: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  cardLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#94A3B8",
    letterSpacing: 1.2,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 15,
  },
  categoryBadge: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  categoryText: { fontSize: 10, fontWeight: "700", color: "#64748B" },

  // NEW: Decline Button
  declineBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 16,
    paddingVertical: 14,
    marginBottom: 12,
    gap: 8,
  },
  declineBtnText: {
    color: "#DC2626",
    fontSize: 14,
    fontWeight: "700",
  },

  // Dual Cards
  dualCardRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  miniCard: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 12,
    elevation: 2,
  },
  miniLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: "#94A3B8",
    marginBottom: 4,
  },
  miniTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#1E293B",
    marginBottom: 8,
  },
  miniAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#6750A410",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  miniActionText: { fontSize: 10, fontWeight: "700", color: "#6750A4" },

  // Pipeline
  progressContainer: { flexDirection: "row", justifyContent: "space-between" },
  stepWrapper: { flex: 1, alignItems: "center" },
  nodeZone: {
    height: 32,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  progressLine: {
    position: "absolute",
    height: 3,
    width: "100%",
    top: "50%",
    marginTop: -1.5,
    zIndex: -1,
  },
  stepIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    backgroundColor: "#fff",
    zIndex: 2,
  },
  indicatorCompleted: { backgroundColor: "#16A34A", borderColor: "#16A34A" },
  indicatorCurrent: { backgroundColor: "#F59E0B", borderColor: "#F59E0B" },
  indicatorFailed: { backgroundColor: "#DC2626", borderColor: "#DC2626" },
  indicatorExpired: { backgroundColor: "#D97706", borderColor: "#D97706" },
  indicatorFuture: { borderColor: "#E5E7EB", backgroundColor: "#F9FAFB" },
  pulseRing: {
    position: "absolute",
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#F59E0B",
    opacity: 0.4,
  },
  pulseRingCompleted: { borderColor: "#16A34A" },
  pulseRingFailed: { borderColor: "#DC2626" },
  pulseRingExpired: { borderColor: "#D97706" },
  stepLabel: {
    fontSize: 8,
    color: "#94A3B8",
    marginTop: 4,
    fontWeight: "600",
    textAlign: "center",
  },

  // Item List
  itemRow: {
    flexDirection: "row",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 12,
  },
  itemImage: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
  },
  itemInfo: { flex: 1, justifyContent: "center" },
  itemTitle: { fontSize: 14, fontWeight: "700", color: "#1E293B" },
  itemSku: { fontSize: 11, color: "#94A3B8", marginTop: 2 },
  itemPriceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  itemQty: { fontSize: 12, fontWeight: "800", color: "#6750A4" },
  itemPrice: { fontSize: 13, fontWeight: "700", color: "#475569" },

  // Billing
  billingSection: {
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  billingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  billingText: { fontSize: 13, color: "#64748B" },
  billingValue: { fontSize: 13, fontWeight: "600", color: "#1E293B" },
  totalRow: { marginTop: 4, paddingTop: 10 },
  totalText: { fontSize: 16, fontWeight: "900", color: "#1E293B" },
  totalValue: { fontSize: 18, fontWeight: "900", color: "#6750A4" },

  // Tracking Floating
  trackingFloatingBtn: {
    position: "absolute",
    bottom: 120,
    right: 20,
    backgroundColor: "#6750A4",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 30,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    elevation: 5,
    shadowColor: "#6750A4",
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  trackingFloatingText: { color: "#fff", fontSize: 14, fontWeight: "800" },

  // Bottom Hub
  bottomHub: {
    position: "absolute",
    bottom: 0,
    width: width,
    backgroundColor: "#fff",
    padding: 20,
    paddingBottom: 20,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 10,
  },
  primaryBtn: {
    height: 56,
    borderRadius: 118,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
  },
  primaryBtnText: { color: "#fff", fontSize: 16, fontWeight: "900" },
  customerImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#10B981",
    justifyContent: "center",
    alignItems: "center",
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
  },
  modalIconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#1E293B",
    marginBottom: 8,
    textAlign: "center",
  },
  modalMessage: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  modalActions: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  modalCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    color: "#64748B",
    fontSize: 14,
    fontWeight: "600",
  },
  modalConfirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#DC2626",
    alignItems: "center",
    justifyContent: "center",
  },
  modalConfirmText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
});
