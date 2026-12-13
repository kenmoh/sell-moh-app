import { createCart } from "@/api/cart";
import { useApiMutation } from "@/hooks/use-api-mutation";
import useCartStore from "@/hooks/use-cart-store";
import { useQueryClient } from "@tanstack/react-query";

export function useQuickCreateCart(
  storeId: string,
  onCartCreated: () => void,
) {
  const queryClient = useQueryClient();

  return useApiMutation({
    mutationFn: () => createCart({ store_id: storeId }),
    onSuccess: (cart) => {
      useCartStore.setState((state) => ({
        carts: [
          ...state.carts,
          {
            id: cart.id,
            name: cart.session_id || "Cart",
            sessionId: cart.session_id,
            storeId,
            customerName: cart.customer_name ?? undefined,
            items: [],
          },
        ],
        activeCartId: cart.id,
        storeCartIds: { ...state.storeCartIds, [storeId]: cart.id },
      }));
      queryClient.invalidateQueries({ queryKey: ["carts"] });
      onCartCreated();
    },
  });
}
