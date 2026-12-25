import {
  fetchProductImportTemplates,
  importProductRows,
  previewProductImport,
  validateProductImport,
} from "@/api/product-import";
import { Button } from "@/components/button";
import AppTextInput from "@/components/text-input";
import { Colors, Radius, Spacing, Typography } from "@/constants/theme";
import type {
  ProductImportEvent,
  ProductImportFieldGuide,
  ProductImportIssue,
  ProductImportRow,
  ProductImportValidation,
} from "@/types/product-import";
import { Lucide } from "@react-native-vector-icons/lucide";
import * as DocumentPicker from "expo-document-picker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type BusyState = "pick" | "preview" | "validate" | "import" | null;
type ImportOutcome = {
  source_row: number;
  status: "created" | "skipped" | "failed";
  detail: string;
};
type ImportProgress = {
  total: number;
  processed: number;
  created: number;
  skipped: number;
  failed: number;
  activeName?: string;
  complete: boolean;
  outcomes: ImportOutcome[];
};
type ImportListItem =
  | { type: "row"; row: ProductImportRow }
  | { type: "outcome"; outcome: ImportOutcome };

function valueAsText(value: unknown) {
  return value == null ? "" : String(value);
}

function fileSizeLabel(size?: number) {
  if (size == null) return "Size unavailable";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function fieldLabel(field: ProductImportFieldGuide) {
  const label = field.header.replace(/_/g, " ");
  return field.required ? `${label} (required)` : label;
}

function hasFormulaIssue(row: ProductImportRow) {
  return row.issues.some((issue) =>
    issue.message.startsWith("Formula cells are not allowed."),
  );
}

function messageFrom(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Product import failed. Please try again.";
}

function RowFieldEditor({
  field,
  row,
  colors,
  disabled,
  onChange,
}: {
  field: ProductImportFieldGuide;
  row: ProductImportRow;
  colors: (typeof Colors)["light"] | (typeof Colors)["dark"];
  disabled: boolean;
  onChange: (field: string, value: string) => void;
}) {
  const value = row.values[field.header];
  const issue = row.issues.find((item) => item.field === field.header);

  if (field.type.toLowerCase() === "boolean") {
    const checked = value === true || valueAsText(value).toLowerCase() === "true";
    return (
      <View style={styles.booleanField}>
        <View style={styles.booleanCopy}>
          <Text style={[styles.fieldLabel, { color: colors.text }]}>
            {fieldLabel(field)}
          </Text>
          {issue && (
            <Text style={[styles.fieldError, { color: colors.textSecondary }]}>
              {issue.message}
            </Text>
          )}
        </View>
        <Switch
          accessibilityHint={field.accepted_values || undefined}
          accessibilityLabel={fieldLabel(field)}
          disabled={disabled}
          onValueChange={(next) => onChange(field.header, String(next))}
          thumbColor={colors.card}
          trackColor={{
            false: colors.backgroundSelected,
            true: colors.buttonPrimary,
          }}
          value={checked}
        />
      </View>
    );
  }

  const type = field.type.toLowerCase();
  const keyboardType = type.includes("integer")
    ? "number-pad"
    : type.includes("decimal") || type.includes("number")
      ? "decimal-pad"
      : "default";

  return (
    <AppTextInput
      accessibilityHint={issue?.message ?? field.accepted_values ?? undefined}
      error={issue?.message}
      keyboardType={keyboardType}
      label={fieldLabel(field)}
      onChangeText={(next) => onChange(field.header, next)}
      placeholder={field.default ? `Default: ${field.default}` : undefined}
      value={valueAsText(value)}
    />
  );
}

function ProductRowCard({
  row,
  fields,
  expanded,
  stale,
  disabled,
  colors,
  onToggle,
  onChange,
}: {
  row: ProductImportRow;
  fields: ProductImportFieldGuide[];
  expanded: boolean;
  stale: boolean;
  disabled: boolean;
  colors: (typeof Colors)["light"] | (typeof Colors)["dark"];
  onToggle: () => void;
  onChange: (sourceRow: number, field: string, value: string) => void;
}) {
  const name = valueAsText(row.values.name).trim() || "Unnamed product";
  const statusLabel = stale
    ? "Needs recheck"
    : row.status === "ready"
      ? "Ready"
      : row.status === "skipped"
        ? "Will skip"
        : `${row.issues.length || 1} issue${row.issues.length === 1 ? "" : "s"}`;
  const statusIcon = stale
    ? "refresh-cw"
    : row.status === "ready"
      ? "circle-check"
      : row.status === "skipped"
        ? "circle-minus"
        : "triangle-alert";
  const statusColor = stale
    ? colors.textSecondary
    : row.status === "ready"
      ? colors.buttonPrimary
      : row.status === "skipped"
        ? colors.textSecondary
        : colors.error;

  return (
    <View
      style={[
        styles.rowCard,
        { backgroundColor: colors.card, borderColor: colors.backgroundElement },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.rowCardHeader}
      >
        <View style={styles.rowCardCopy}>
          <Text numberOfLines={1} style={[styles.rowName, { color: colors.text }]}>
            {name}
          </Text>
          <Text style={[styles.rowSource, { color: colors.textSecondary }]}>
            Row {row.source_row}
          </Text>
        </View>
        <View style={styles.rowStatus}>
          <Lucide name={statusIcon} size={16} color={statusColor} />
          <Text style={[styles.rowStatusText, { color: colors.text }]}>
            {statusLabel}
          </Text>
          <Lucide
            name={expanded ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.textSecondary}
          />
        </View>
      </Pressable>
      {expanded && (
        <View style={styles.rowEditor}>
          {row.message ? (
            <Text style={[styles.rowMessage, { color: colors.textSecondary }]}>
              {row.message}
            </Text>
          ) : null}
          {fields
            .filter((field) => field.header.toLowerCase() !== "sku")
            .map((field) => (
              <RowFieldEditor
                key={field.header}
                colors={colors}
                disabled={disabled}
                field={field}
                onChange={(name, value) => onChange(row.source_row, name, value)}
                row={row}
              />
            ))}
          {row.issues
            .filter(
              (issue: ProductImportIssue) =>
                !fields.some((field) => field.header === issue.field),
            )
            .map((issue, index) => (
              <Text
                key={`${row.source_row}-issue-${index}`}
                style={[styles.fieldError, { color: colors.textSecondary }]}
              >
                {issue.message}
              </Text>
            ))}
        </View>
      )}
    </View>
  );
}

function OutcomeCard({
  outcome,
  colors,
}: {
  outcome: ImportOutcome;
  colors: (typeof Colors)["light"] | (typeof Colors)["dark"];
}) {
  const icon =
    outcome.status === "created"
      ? "circle-check"
      : outcome.status === "skipped"
        ? "circle-minus"
        : "triangle-alert";
  const iconColor =
    outcome.status === "failed" ? colors.error : colors.buttonPrimary;

  return (
    <View
      style={[
        styles.outcomeCard,
        { backgroundColor: colors.card, borderColor: colors.backgroundElement },
      ]}
    >
      <Lucide name={icon} size={18} color={iconColor} />
      <View style={styles.outcomeCopy}>
        <Text style={[styles.outcomeTitle, { color: colors.text }]}>
          Row {outcome.source_row} · {outcome.status}
        </Text>
        <Text style={[styles.outcomeDetail, { color: colors.textSecondary }]}>
          {outcome.detail}
        </Text>
      </View>
    </View>
  );
}

export default function ProductImportScreen() {
  const params = useLocalSearchParams<{ storeId?: string }>();
  const storeId = params.storeId ?? "";
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const controllerRef = useRef<AbortController | null>(null);
  const streamStarted = useRef(false);
  const streamCompleted = useRef(false);
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [rows, setRows] = useState<ProductImportRow[]>([]);
  const [validation, setValidation] = useState<ProductImportValidation | null>(
    null,
  );
  const [validated, setValidated] = useState(false);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [showFieldGuide, setShowFieldGuide] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [streamInterrupted, setStreamInterrupted] = useState(false);

  const templatesQuery = useQuery({
    queryKey: ["product-import-templates"],
    queryFn: fetchProductImportTemplates,
  });
  const templates = templatesQuery.data;
  const readyCount = rows.filter((row) => row.status === "ready").length;
  const invalidCount = rows.filter((row) => row.status === "invalid").length;
  const skippedCount = rows.filter((row) => row.status === "skipped").length;
  const hasRows = rows.length > 0;
  const importBlocked =
    validated &&
    (!validation?.can_import || readyCount === 0 || !storeId.length);

  const listItems: ImportListItem[] = progress?.outcomes.length
    ? progress.outcomes.map((outcome) => ({ type: "outcome", outcome }))
    : rows.map((row) => ({ type: "row", row }));

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const handlePickFile = async () => {
    setBusy("pick");
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "text/csv",
          "text/comma-separated-values",
          XLSX_MIME_TYPE,
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;

      const picked = result.assets[0];
      if (!picked) return;
      const extension = picked.name.toLowerCase().split(".").pop();
      if (extension !== "csv" && extension !== "xlsx") {
        setError("Choose a CSV or XLSX file.");
        return;
      }
      if (picked.size != null && picked.size > MAX_FILE_SIZE) {
        setError("This file is larger than 5 MB. Choose a smaller file.");
        return;
      }

      setFile(picked);
      setRows([]);
      setValidation(null);
      setValidated(false);
      setProgress(null);
      setStreamInterrupted(false);
      setConfirmImport(false);
    } catch (pickError) {
      setError(messageFrom(pickError));
    } finally {
      setBusy(null);
    }
  };

  const handlePreview = async () => {
    if (!file || !storeId) {
      setError("Choose a store and a file before previewing.");
      return;
    }
    setBusy("preview");
    setError(null);
    setRows([]);
    setValidation(null);
    setValidated(false);
    setProgress(null);
    try {
      const result = await previewProductImport(storeId, file);
      setRows(result.rows);
      setValidation(result);
      setValidated(true);
      setExpandedRow(
        result.rows.find((row) => row.status === "invalid")?.source_row ?? null,
      );
      if (!result.rows.length) {
        setError("No product rows were found in this file. Choose another file.");
      }
    } catch (previewError) {
      setError(messageFrom(previewError));
    } finally {
      setBusy(null);
    }
  };

  const handleValidate = async () => {
    if (!storeId) {
      setError("Choose a store before validating product rows.");
      return;
    }
    if (rows.some(hasFormulaIssue)) {
      setError("Replace every formula cell with a fixed value before validating.");
      return;
    }
    setBusy("validate");
    setError(null);
    try {
      const result = await validateProductImport(storeId, rows);
      setRows(result.rows);
      setValidation(result);
      setValidated(true);
      setProgress(null);
    } catch (validationError) {
      setError(messageFrom(validationError));
    } finally {
      setBusy(null);
    }
  };

  const editValue = (sourceRow: number, field: string, value: string) => {
    setRows((current) =>
      current.map((row) =>
        row.source_row === sourceRow
          ? {
              ...row,
              values: { ...row.values, [field]: value },
              issues: row.issues.filter(
                (issue) =>
                  !(
                    issue.field === field &&
                    issue.message.startsWith("Formula cells are not allowed.")
                  ),
              ),
            }
          : row,
      ),
    );
    setValidation(null);
    setValidated(false);
    setProgress(null);
    setStreamInterrupted(false);
    setConfirmImport(false);
    setError(null);
  };

  const handleTemplateDownload = async (url?: string) => {
    if (!url) {
      setError("This template is not available yet. Try again in a moment.");
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setError("Could not open the template link. Check your connection and try again.");
    }
  };

  const handleImport = async () => {
    if (!validation || !validated || !validation.can_import || !readyCount) return;
    setConfirmImport(false);
    setBusy("import");
    setError(null);
    setProgress(null);
    setStreamInterrupted(false);
    streamStarted.current = false;
    streamCompleted.current = false;
    const controller = new AbortController();
    controllerRef.current = controller;

    const handleEvent = (event: ProductImportEvent) => {
      streamStarted.current = true;
      if (event.event === "complete") streamCompleted.current = true;
      setProgress((current) => {
        const base: ImportProgress = current ?? {
          total: rows.length,
          processed: 0,
          created: 0,
          skipped: 0,
          failed: 0,
          complete: false,
          outcomes: [],
        };
        if (event.event === "started") {
          return {
            ...base,
            total: event.total ?? base.total,
            processed: event.processed ?? base.processed,
            created: event.created ?? base.created,
            skipped: event.skipped ?? base.skipped,
            failed: event.failed ?? base.failed,
          };
        }
        if (event.event === "creating") {
          return { ...base, activeName: event.name };
        }
        if (event.event === "complete") {
          return {
            ...base,
            total: event.total ?? base.total,
            processed: event.processed ?? base.processed,
            created: event.created ?? base.created,
            skipped: event.skipped ?? base.skipped,
            failed: event.failed ?? base.failed,
            activeName: undefined,
            complete: true,
          };
        }

        const isOutcome = ["created", "skipped", "failed"].includes(event.event);
        const outcome: ImportOutcome | null =
          isOutcome && event.source_row != null
            ? {
                source_row: event.source_row,
                status: event.event as ImportOutcome["status"],
                detail:
                  event.message ??
                  event.issues
                    ?.map((issue) => `${issue.field}: ${issue.message}`)
                    .join("; ") ??
                  event.name ??
                  "",
              }
            : null;

        return {
          ...base,
          total: event.total ?? base.total,
          processed: event.processed ?? base.processed,
          created: event.created ?? base.created,
          skipped: event.skipped ?? base.skipped,
          failed: event.failed ?? base.failed,
          activeName: undefined,
          outcomes: outcome ? [...base.outcomes, outcome] : base.outcomes,
        };
      });
    };

    try {
      await importProductRows(storeId, rows, handleEvent, controller.signal);
      if (!streamCompleted.current) {
        throw new Error("The import stream ended before its final summary arrived.");
      }
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    } catch (importError) {
      if (streamStarted.current) {
        setStreamInterrupted(true);
        void queryClient.invalidateQueries({ queryKey: ["products"] });
        setError(
          `${messageFrom(importError)} Product rows may already have been created. Review this store's catalog before trying again.`,
        );
      } else {
        setError(messageFrom(importError));
      }
    } finally {
      setBusy(null);
      controllerRef.current = null;
    }
  };

  const handlePrimaryAction = () => {
    if (busy) return;
    if (progress?.complete || streamInterrupted) {
      router.back();
      return;
    }
    if (!file) {
      void handlePickFile();
      return;
    }
    if (!hasRows) {
      void handlePreview();
      return;
    }
    if (!validated) {
      void handleValidate();
      return;
    }
    if (!importBlocked) setConfirmImport(true);
  };

  const primaryTitle = progress?.complete
    ? "Return to inventory"
    : streamInterrupted
      ? "Review catalog"
      : !file
        ? "Choose a file"
        : !hasRows
          ? "Preview file"
          : !validated
            ? "Revalidate changes"
            : importBlocked
              ? "Import unavailable"
              : "Import products";

  const primaryLoading =
    busy === "pick" || busy === "preview" || busy === "validate";

  const renderItem = ({ item }: { item: ImportListItem }) =>
    item.type === "row" ? (
      <ProductRowCard
        colors={colors}
        disabled={busy !== null || progress != null}
        expanded={expandedRow === item.row.source_row}
        fields={templates?.fields ?? []}
        onChange={editValue}
        stale={!validated}
        onToggle={() =>
          setExpandedRow((current) =>
            current === item.row.source_row ? null : item.row.source_row,
          )
        }
        row={item.row}
      />
    ) : (
      <OutcomeCard colors={colors} outcome={item.outcome} />
    );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: "Import Products" }} />
      <FlatList
        data={listItems}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) =>
          item.type === "row"
            ? `row-${item.row.source_row}`
            : `outcome-${item.outcome.source_row}`
        }
        ListEmptyComponent={
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.backgroundElement },
            ]}
          >
            <View
              style={[
                styles.emptyIcon,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <Lucide name="file-spreadsheet" size={22} color={colors.buttonPrimary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Your preview will appear here
            </Text>
            <Text style={[styles.emptyCopy, { color: colors.textSecondary }]}>
              Choose a CSV or Excel file to review its rows before adding products.
            </Text>
          </View>
        }
        ListHeaderComponent={
          <View style={styles.contentHeader}>
            <View style={styles.intro}>
              <Text style={[styles.introTitle, { color: colors.text }]}>
                Review before you add
              </Text>
              <Text style={[styles.introCopy, { color: colors.textSecondary }]}>
                Check every row first. New products get their SKU automatically.
              </Text>
            </View>

            <View
              style={[
                styles.surfaceCard,
                { backgroundColor: colors.card, borderColor: colors.backgroundElement },
              ]}
            >
              <View style={styles.sectionHeading}>
                <View style={styles.sectionIcon}>
                  <Lucide name="download" size={18} color={colors.buttonPrimary} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Start with a template
                  </Text>
                  <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                    Prices use {templates?.currency_code ?? "your store currency"}.
                  </Text>
                </View>
              </View>
              {templatesQuery.isPending ? (
                <ActivityIndicator color={colors.buttonPrimary} />
              ) : templatesQuery.isError ? (
                <View style={styles.inlineState}>
                  <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                    Template links could not load.
                  </Text>
                  <Button
                    onPress={() => void templatesQuery.refetch()}
                    size="sm"
                    title="Try again"
                    variant="ghost"
                  />
                </View>
              ) : (
                <View style={styles.templateActions}>
                  <Button
                    leftIcon={(color) => (
                      <Lucide name="download" size={16} color={color} />
                    )}
                    onPress={() => void handleTemplateDownload(templates?.csv_url)}
                    size="sm"
                    style={styles.templateButton}
                    title="CSV"
                    variant="outline"
                  />
                  <Button
                    leftIcon={(color) => (
                      <Lucide name="download" size={16} color={color} />
                    )}
                    onPress={() => void handleTemplateDownload(templates?.xlsx_url)}
                    size="sm"
                    style={styles.templateButton}
                    title="Excel"
                    variant="outline"
                  />
                </View>
              )}
              {templates?.fields.length ? (
                <View style={styles.fieldGuideSection}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showFieldGuide }}
                    onPress={() => setShowFieldGuide((current) => !current)}
                    style={styles.fieldGuideToggle}
                  >
                    <Text style={[styles.fieldGuideTitle, { color: colors.text }]}>
                      Column guide · {templates.fields.length} fields
                    </Text>
                    <Lucide
                      name={showFieldGuide ? "chevron-up" : "chevron-down"}
                      size={16}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                  {showFieldGuide && (
                    <View style={styles.fieldGuideList}>
                      {templates.fields
                        .filter((field) => field.header.toLowerCase() !== "sku")
                        .map((field) => (
                          <View
                            key={field.header}
                            style={[
                              styles.guideRow,
                              { borderTopColor: colors.backgroundElement },
                            ]}
                          >
                            <View style={styles.guideCopy}>
                              <Text style={[styles.guideName, { color: colors.text }]}>
                                {field.header.replace(/_/g, " ")}
                                {field.required ? " · Required" : " · Optional"}
                              </Text>
                              <Text
                                style={[
                                  styles.guideDetail,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                {field.type}
                                {field.accepted_values
                                  ? ` · ${field.accepted_values}`
                                  : ""}
                                {field.default ? ` · Default: ${field.default}` : ""}
                              </Text>
                            </View>
                          </View>
                        ))}
                    </View>
                  )}
                </View>
              ) : null}
            </View>

            <View
              style={[
                styles.surfaceCard,
                { backgroundColor: colors.card, borderColor: colors.backgroundElement },
              ]}
            >
              <View style={styles.sectionHeading}>
                <View style={styles.sectionIcon}>
                  <Lucide name="file-up" size={18} color={colors.buttonPrimary} />
                </View>
                <View style={styles.sectionCopy}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Choose your file
                  </Text>
                  <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                    CSV or XLSX, up to 5 MB and 500 rows.
                  </Text>
                </View>
              </View>
              {file ? (
                <View
                  style={[
                    styles.selectedFile,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <Lucide name="file-spreadsheet" size={18} color={colors.buttonPrimary} />
                  <View style={styles.selectedFileCopy}>
                    <Text
                      numberOfLines={1}
                      style={[styles.selectedFileName, { color: colors.text }]}
                    >
                      {file.name}
                    </Text>
                    <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                      {fileSizeLabel(file.size)}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityLabel="Choose a different file"
                    accessibilityRole="button"
                    disabled={busy !== null}
                    hitSlop={Spacing.two}
                    onPress={() => void handlePickFile()}
                    style={styles.replaceFileButton}
                  >
                    <Lucide name="refresh-cw" size={18} color={colors.buttonPrimary} />
                  </Pressable>
                </View>
              ) : (
                <Button
                  leftIcon={(color) => (
                    <Lucide name="folder-open" size={18} color={color} />
                  )}
                  loading={busy === "pick"}
                  onPress={() => void handlePickFile()}
                  title="Browse files"
                  variant="outline"
                />
              )}
            </View>

            {validation && (
              <View
                style={[
                  styles.surfaceCard,
                  { backgroundColor: colors.card, borderColor: colors.backgroundElement },
                ]}
              >
                <View style={styles.sectionHeading}>
                  <View style={styles.sectionCopy}>
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>
                      {validated ? "Preview checked" : "Changes need a new check"}
                    </Text>
                    <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                      {validated
                        ? `${rows.length} source rows · ${validation.capacity.requested} new products requested`
                        : "Recheck your edits before importing."}
                    </Text>
                  </View>
                </View>
                <View style={styles.summaryRow}>
                  <SummaryCount
                    colors={colors}
                    label="Ready"
                    value={readyCount}
                  />
                  <SummaryCount
                    colors={colors}
                    label="Needs work"
                    value={invalidCount}
                  />
                  <SummaryCount
                    colors={colors}
                    label="Skipped"
                    value={skippedCount}
                  />
                </View>
                <Text style={[styles.capacityCopy, { color: colors.textSecondary }]}>
                  {validation.capacity.remaining == null
                    ? `${validation.capacity.used} products in this store. No product cap is set.`
                    : `${validation.capacity.remaining} product slots remain in this store.`}
                </Text>
                {validated && !validation.can_import && (
                  <View
                    style={[
                      styles.notice,
                      { backgroundColor: colors.backgroundElement },
                    ]}
                  >
                    <Lucide name="triangle-alert" size={18} color={colors.error} />
                    <Text style={[styles.noticeCopy, { color: colors.text }]}>
                      The valid new products exceed available capacity. Nothing will be
                      created until the batch fits.
                    </Text>
                  </View>
                )}
                {validated && readyCount === 0 && (
                  <Text style={[styles.capacityCopy, { color: colors.textSecondary }]}>
                    There are no valid new products to import yet.
                  </Text>
                )}
              </View>
            )}

            {hasRows && !validation && (
              <View
                style={[
                  styles.notice,
                  { backgroundColor: colors.backgroundElement },
                ]}
              >
                <Lucide name="refresh-cw" size={18} color={colors.textSecondary} />
                <Text style={[styles.noticeCopy, { color: colors.text }]}>
                  Your edits need a new check. Revalidate the rows before importing.
                </Text>
              </View>
            )}

            {progress && (
              <View
                accessibilityLiveRegion="polite"
                style={[
                  styles.surfaceCard,
                  { backgroundColor: colors.card, borderColor: colors.backgroundElement },
                ]}
              >
                <View style={styles.progressHeading}>
                  <View style={styles.sectionCopy}>
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>
                      {progress.complete ? "Import complete" : "Import in progress"}
                    </Text>
                    <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                      {progress.activeName
                        ? `Adding ${progress.activeName}`
                        : `${progress.processed} of ${progress.total} rows processed`}
                    </Text>
                  </View>
                  {!progress.complete && (
                    <ActivityIndicator color={colors.buttonPrimary} />
                  )}
                </View>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: colors.buttonPrimary,
                        width: `${
                          progress.total
                            ? Math.min((progress.processed / progress.total) * 100, 100)
                            : 0
                        }%`,
                      },
                    ]}
                  />
                </View>
                <View style={styles.summaryRow}>
                  <SummaryCount colors={colors} label="Created" value={progress.created} />
                  <SummaryCount colors={colors} label="Skipped" value={progress.skipped} />
                  <SummaryCount colors={colors} label="Failed" value={progress.failed} />
                </View>
                {progress.complete && (
                  <Text style={[styles.capacityCopy, { color: colors.textSecondary }]}>
                    Review each result below, then return to the product list.
                  </Text>
                )}
              </View>
            )}

            {error && (
              <View
                accessibilityRole="alert"
                style={[
                  styles.errorBanner,
                  { backgroundColor: colors.backgroundElement },
                ]}
              >
                <Lucide name="triangle-alert" size={18} color={colors.error} />
                <Text style={[styles.errorCopy, { color: colors.text }]}>{error}</Text>
              </View>
            )}

            <View style={styles.rowsHeading}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {progress?.outcomes.length
                  ? "Row results"
                  : hasRows
                    ? "Product rows"
                    : "Preview"}
              </Text>
              {hasRows && !progress?.outcomes.length ? (
                <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
                  {rows.length} rows
                </Text>
              ) : null}
            </View>
          </View>
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + Spacing.four },
        ]}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
      />

      <View
        style={[
          styles.actionBar,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.backgroundElement,
            paddingBottom: Math.max(insets.bottom, Spacing.two),
          },
        ]}
      >
        {confirmImport ? (
          <View style={styles.confirmation}>
            <Text style={[styles.confirmTitle, { color: colors.text }]}>
              Import {readyCount} new products?
            </Text>
            <Text style={[styles.supportingText, { color: colors.textSecondary }]}>
              Existing products will be skipped. This action cannot be undone.
            </Text>
            <View style={styles.confirmActions}>
              <Button
                onPress={() => setConfirmImport(false)}
                style={styles.confirmButton}
                title="Cancel"
                variant="outline"
              />
              <Button
                onPress={() => void handleImport()}
                style={styles.confirmButton}
                title="Start import"
              />
            </View>
          </View>
        ) : (
          <Button
            disabled={
              busy !== null ||
              (validated && !progress?.complete && !streamInterrupted && importBlocked)
            }
            loading={primaryLoading}
            loadingTitle={
              busy === "pick"
                ? "Opening files"
                : busy === "preview"
                  ? "Checking file"
                  : "Rechecking rows"
            }
            onPress={handlePrimaryAction}
            title={primaryTitle}
            fullWidth
          />
        )}
      </View>
    </View>
  );
}

function SummaryCount({
  colors,
  label,
  value,
}: {
  colors: (typeof Colors)["light"] | (typeof Colors)["dark"];
  label: string;
  value: number;
}) {
  return (
    <View
      style={[
        styles.summaryCount,
        { backgroundColor: colors.backgroundElement },
      ]}
    >
      <Text style={[styles.summaryValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  contentHeader: { gap: Spacing.three, padding: Spacing.three },
  intro: { gap: Spacing.one, paddingBottom: Spacing.one },
  introTitle: {
    fontSize: Typography.title,
    fontWeight: "800",
    lineHeight: Typography.titleLine,
  },
  introCopy: { fontSize: Typography.body, lineHeight: Typography.bodyLine },
  surfaceCard: {
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.three,
    padding: Spacing.three,
  },
  sectionHeading: { alignItems: "center", flexDirection: "row", gap: Spacing.two },
  sectionIcon: {
    alignItems: "center",
    backgroundColor: "transparent",
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  sectionCopy: { flex: 1, gap: Spacing.half },
  sectionTitle: { fontSize: Typography.section, fontWeight: "700" },
  supportingText: { fontSize: Typography.caption, lineHeight: Typography.captionLine },
  templateActions: { flexDirection: "row", gap: Spacing.two },
  templateButton: { flex: 1 },
  inlineState: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  fieldGuideSection: { gap: Spacing.two },
  fieldGuideToggle: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 44,
  },
  fieldGuideTitle: { fontSize: Typography.body, fontWeight: "600" },
  fieldGuideList: { gap: Spacing.two },
  guideRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  guideCopy: { gap: Spacing.half },
  guideName: { fontSize: Typography.label, fontWeight: "600" },
  guideDetail: { fontSize: Typography.caption, lineHeight: Typography.captionLine },
  selectedFile: {
    alignItems: "center",
    borderRadius: Radius.control,
    flexDirection: "row",
    gap: Spacing.two,
    minHeight: 56,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
  },
  selectedFileCopy: { flex: 1, gap: Spacing.half },
  selectedFileName: { fontSize: Typography.body, fontWeight: "600" },
  replaceFileButton: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  summaryRow: { flexDirection: "row", gap: Spacing.two },
  summaryCount: {
    alignItems: "center",
    borderRadius: Radius.control,
    flex: 1,
    gap: Spacing.half,
    minHeight: 64,
    justifyContent: "center",
    padding: Spacing.two,
  },
  summaryValue: { fontSize: Typography.stat, fontWeight: "800" },
  summaryLabel: { fontSize: Typography.caption, textAlign: "center" },
  capacityCopy: { fontSize: Typography.caption, lineHeight: Typography.captionLine },
  notice: {
    alignItems: "flex-start",
    borderRadius: Radius.control,
    flexDirection: "row",
    gap: Spacing.two,
    padding: Spacing.two,
  },
  noticeCopy: { flex: 1, fontSize: Typography.caption, lineHeight: Typography.captionLine },
  progressHeading: { alignItems: "center", flexDirection: "row", gap: Spacing.two },
  progressTrack: { borderRadius: Radius.pill, height: Spacing.one, overflow: "hidden" },
  progressFill: { borderRadius: Radius.pill, height: "100%" },
  errorBanner: {
    alignItems: "flex-start",
    borderRadius: Radius.control,
    flexDirection: "row",
    gap: Spacing.two,
    padding: Spacing.three,
  },
  errorCopy: { flex: 1, fontSize: Typography.body, lineHeight: Typography.bodyLine },
  rowsHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: Spacing.one,
  },
  listContent: { flexGrow: 1 },
  rowCard: {
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    overflow: "hidden",
  },
  rowCardHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.two,
    minHeight: 64,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowCardCopy: { flex: 1, gap: Spacing.half },
  rowName: { fontSize: Typography.body, fontWeight: "700" },
  rowSource: { fontSize: Typography.caption },
  rowStatus: { alignItems: "center", flexDirection: "row", gap: Spacing.one },
  rowStatusText: { fontSize: Typography.caption, fontWeight: "600" },
  rowEditor: { gap: Spacing.three, padding: Spacing.three, paddingTop: Spacing.one },
  rowMessage: { fontSize: Typography.caption, lineHeight: Typography.captionLine },
  fieldLabel: { fontSize: Typography.body, fontWeight: "600" },
  fieldError: { fontSize: Typography.caption, lineHeight: Typography.captionLine },
  booleanField: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.two,
    minHeight: 48,
  },
  booleanCopy: { flex: 1, gap: Spacing.half },
  outcomeCard: {
    alignItems: "flex-start",
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    padding: Spacing.three,
  },
  outcomeCopy: { flex: 1, gap: Spacing.half },
  outcomeTitle: { fontSize: Typography.body, fontWeight: "700" },
  outcomeDetail: { fontSize: Typography.caption, lineHeight: Typography.captionLine },
  emptyCard: {
    alignItems: "center",
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    padding: Spacing.four,
  },
  emptyIcon: {
    alignItems: "center",
    borderRadius: Radius.pill,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  emptyTitle: { fontSize: Typography.body, fontWeight: "700", textAlign: "center" },
  emptyCopy: { fontSize: Typography.caption, lineHeight: Typography.captionLine, textAlign: "center" },
  actionBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  confirmation: { gap: Spacing.two },
  confirmTitle: { fontSize: Typography.body, fontWeight: "700" },
  confirmActions: { flexDirection: "row", gap: Spacing.two },
  confirmButton: { flex: 1 },
});