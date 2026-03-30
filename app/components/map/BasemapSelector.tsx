"use client";
import {
  Popover,
  Portal,
  Image,
  VStack,
  IconButton,
  Flex,
  Heading,
} from "@chakra-ui/react";
import { CheckIcon, MapTrifoldIcon } from "@phosphor-icons/react";

export interface BasemapOption {
  id: string;
  name: string;
  tileUrl: string;
  thumbnailUrl: string;
}

const basemapOptions: BasemapOption[] = [
  {
    id: "light",
    name: "Light",
    tileUrl: "https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
    thumbnailUrl: "https://basemaps.cartocdn.com/light_all/2/2/1@2x.png",
  },
  {
    id: "satellite",
    name: "Satellite",
    tileUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    thumbnailUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/1/2",
  },
  {
    id: "dark",
    name: "Dark",
    tileUrl: "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
    thumbnailUrl: "https://basemaps.cartocdn.com/dark_all/2/2/1@2x.png",
  },
];

interface BasemapSelectorProps {
  display: Record<string, string> | string;
  currentBasemap: string;
  onBasemapChange: (tileUrl: string) => void;
}

export function BasemapSelector({
  display,
  currentBasemap,
  onBasemapChange,
}: BasemapSelectorProps) {
  const currentOption =
    basemapOptions.find((option) => option.tileUrl === currentBasemap) ||
    basemapOptions[0];

  return (
    <Popover.Root positioning={{ placement: "top-start", strategy: "fixed" }}>
      <Popover.Trigger asChild>
        <IconButton
          display={display}
          variant="subtle"
          size="lg"
          bg={currentOption ? `url(${currentOption.thumbnailUrl})` : "bg"}
          bgSize="cover"
          position="absolute"
          pointerEvents="all"
          bottom={{ base: "4.25rem", md: "calc(7rem - 2px)" }}
          left={{ base: 3.5, md: "calc(0.5rem - 2px)" }}
          zIndex={510}
          boxShadow="md"
          border="1px solid"
          borderColor={
            currentOption.id === "light" ? "border" : "border.inverted"
          }
          animation={{
            base: "0.16s ease-out 1 forwards slide-from-bottom-full, 0.24s ease-out 1 forwards fade-in",
            md: "none",
          }}
        >
          <MapTrifoldIcon
            fill={
              currentOption.id === "light"
                ? "var(--chakra-colors-fg-muted)"
                : "var(--chakra-colors-fg-inverted)"
            }
          />
        </IconButton>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
        <Popover.Content maxW="12rem">
          <Popover.Body p={3}>
            <VStack gap={2} align="stretch">
              <Heading
                size="xs"
                fontWeight="medium"
                textTransform="uppercase"
                letterSpacing="wide"
                as="p"
                color="fg.muted"
              >
                Basemap Style
              </Heading>
              {basemapOptions.map((option) => (
                <Flex
                  key={option.id}
                  gap={2}
                  cursor="pointer"
                  alignItems="center"
                  onClick={() => onBasemapChange(option.tileUrl)}
                  overflow="hidden"
                  _hover={{ color: "primary.solid" }}
                  transition="border-color 0.2s"
                >
                  <Image
                    src={option.thumbnailUrl}
                    alt={option.name}
                    width="40px"
                    height="40px"
                    objectFit="cover"
                    overflow="hidden"
                    borderRadius="md"
                    border="2px solid"
                    borderColor={
                      option.tileUrl === currentBasemap
                        ? "primary.solid"
                        : "border"
                    }
                  />
                  <Heading
                    size="sm"
                    mr="auto"
                    as="p"
                    my={0}
                    color={
                      option.tileUrl === currentBasemap ? "primary.solid" : "fg"
                    }
                  >
                    {option.name}
                  </Heading>
                  {option.tileUrl === currentBasemap && (
                    <CheckIcon
                      fill="var(--chakra-colors-primary-solid)"
                      weight="bold"
                    />
                  )}
                </Flex>
              ))}
            </VStack>
          </Popover.Body>
        </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
