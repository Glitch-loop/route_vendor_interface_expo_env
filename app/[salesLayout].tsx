// Libraries
import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, Text, KeyboardAvoidingView } from 'react-native';
import tw from 'twrnc';
import { Router, useRouter } from 'expo-router';
import { useLocalSearchParams } from 'expo-router/build/hooks';
import { BackHandler } from 'react-native';

// Enums
import PAYMENT_METHODS from '@/src/core/enums/PaymentMethod';
import { DAY_OPERATIONS } from '@/src/core/enums/DayOperations';

// Redux context.
import { useDispatch, useSelector } from 'react-redux';
import { AppDispatch, RootState } from '@/redux/store';
import { setStores } from '@/redux/slices/storesSlice';
import { setDayOperations } from '@/redux/slices/dayOperationsSlice';
import { setProductInventory } from '@/redux/slices/productsInventorySlice';
import { setRouteTransactionDescription, clearRouteTransactionDescription } from '@/redux/slices/routeTransactionDescriptionTempSlice';

// UI Components
import { ActivityIndicator } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import ResultSale from '@/components/sale-layout/ResultSale';
import SubtotalLine from '@/components/sale-layout/SubtotalLine';
import MenuHeader from '@/components/shared-components/MenuHeader';
import SaleSummarize from '@/components/sale-layout/SaleSummarize';
import ActionDialog from '@/components/shared-components/ActionDialog';
import ProjectButton from '@/components/shared-components/ProjectButton';
import PaymentProcess from '@/components/sale-layout/payment/PaymentProcess';
import TableProduct from '@/components/sale-layout/table-product/TableProduct';
import ConfirmationBand from '@/components/shared-components/ConfirmationBand';
import SummarizeHistoricRouteTransaction from '@/components/transaction-components/SummarizeHistoricRouteTransaction';

// Mapper and DTOs
import RouteTransactionDescriptionDTO from '@/src/application/dto/RouteTransactionDescriptionDTO';
import ProductInventoryDTO from "@/src/application/dto/ProductInventoryDTO";
import ProductDTO from '@/src/application/dto/ProductDTO';
import StoreDTO from '@/src/application/dto/StoreDTO';
import DayOperationDTO from '@/src/application/dto/DayOperationDTO';
import RouteTransactionDTO from '@/src/application/dto/RouteTransactionDTO';

// Use cases and queries
import { container, container as di_container } from '@/src/infrastructure/di/container';
import RetrieveDayOperationQuery from '@/src/application/queries/RetrieveDayOperationQuery';
import ListAllRegisterdStoresQuery from '@/src/application/queries/ListAllRegisterdStoresQuery';
import RegisterNewRouteTransaction from '@/src/application/commands/RegisterNewRouteTransaction';
import VisitClientOutOfRouteUseCase from '@/src/application/commands/VisitClientOutOfRouteUseCase';
import ListRouteTransactionsOfStoreQuery from '@/src/application/queries/ListRouteTransactionsOfStoreQuery';
import RetrieveRouteTransactionByIDQuery from '@/src/application/queries/RetrieveRouteTransactionByIDQuery';
import RetrieveCurrentShiftInventoryQuery from '@/src/application/queries/RetrieveCurrentShiftInventoryQuery';
import ConfirmClientProspectAsClientUseCase from '@/src/application/commands/ConfirmClientProspectAsClientUseCase';
import RetrieveHistoricRouteTransactionByStoreQuery from '@/src/application/queries/RetrieveHistoricRouteTransactionByStoreQuery';
import VisitClientWithoutMakeARouteTransactionUseCase from '@/src/application/commands/VisitClientWithoutMakeARouteTransactionUseCase';

// Classes
import ProductClass from '@/classes/ProductClass';

// Services
import DataReplicationService from '@/src/infrastructure/services/DataReplicationService';
import { BluetoothPrinterService } from '@/src/infrastructure/services/BluetoothPrinterService';

// Hooks
import useNetworkState from '@/hooks/useNetworkState'; 
import useCurrentLocation from '@/hooks/useCurrentLocation';

// Utils
import { 
  getProductDevolutionBalanceWithoutNegativeNumber,
  getMessageForProductDevolutionOperation,
  getGreatTotal,
  productCommitedValidation,
  getTicket,
  getRouteTransactionDescriptionsFromRouteTransactionOfParticularType
} from '@/utils/route-transaciton/utils';
import { createMapProductInventoryWithProduct } from '@/utils/inventory/utils';
import { Coordinates } from '@/src/core/object-values/Coordinates';

type typeSearchParams = {
  id_store_param: string;
  id_day_operation_dependent_param?: string;
  id_route_transaction_param?: string;
  is_selling_out_of_route?: string;
  is_prospect_of_client_confirmation?: string;
}

// function productCommitedValidation(
//   productInventory: Map<string, ProductInventoryDTO>,
//   productsToCommit:RouteTransactionDescriptionDTO[],
//   productSharingInventory:RouteTransactionDescriptionDTO[],
//   isProductReposition:boolean
// ):RouteTransactionDescriptionDTO[] {
//   return productCommitedValidation(
//     productInventory, productsToCommit, productSharingInventory, isProductReposition);
//   // const {data, responseCode, error} = responseProductCommitedValidation;
//   // if (responseCode === 400) {
//   //   Toast.show({type: 'error', 
//   //     text1:'Cantidad a vender excede el inventario.', 
//   //     text2: error
//   //   });
//   // }
//   // return data;
// }

function pushProductToCommitList(productsToCommit:RouteTransactionDescriptionDTO[], productMovement: RouteTransactionDescriptionDTO) {
  const productToCommitForValidation: RouteTransactionDescriptionDTO[] = [];
  const { id_product_inventory } = productMovement;
  const index:number = productsToCommit.findIndex((product: RouteTransactionDescriptionDTO) => product.id_product_inventory === id_product_inventory);
  
  if (index === -1) {
    // New product to commit
    productToCommitForValidation.push(...productsToCommit, {...productMovement});
  } else {
    // Product already in the list, updating amount
    productsToCommit.forEach((product: RouteTransactionDescriptionDTO, idx:number) => {
      if (idx === index) {
        productToCommitForValidation.push({...productMovement});
      } else {
        productToCommitForValidation.push({...product});
      }
    });
  }

  return productToCommitForValidation;
}

function mergeProductToCommitFromDifferentContext(
  contextA: RouteTransactionDescriptionDTO[], 
  contextB: RouteTransactionDescriptionDTO[]
): RouteTransactionDescriptionDTO[] {
  const mergedByProductInventory = new Map<string, RouteTransactionDescriptionDTO>();

  // Combine both arrays so aggregation rules apply equally to all items
  for (const movement of [...contextA, ...contextB]) {
    // Safety check against undefined/null keys
    if (!movement.id_product_inventory) continue;

    const existing = mergedByProductInventory.get(movement.id_product_inventory);

    if (!existing) {
      mergedByProductInventory.set(movement.id_product_inventory, { 
        ...movement,
        amount: Number(movement.amount || 0),
      });
    } else {
      mergedByProductInventory.set(movement.id_product_inventory, {
        ...existing,
        // Accumulate amounts safely
        amount: Number(existing.amount) + Number(movement.amount || 0),
      });
    }
  }

  return Array.from(mergedByProductInventory.values());
}

function getPricesForStartedRouteTransaction(
  routeTransactionDescriptions: RouteTransactionDescriptionDTO[], 
  mapProductClass: Map<string, ProductClass>,
  idLocation: string | undefined,
  idRouteDay: string | undefined,
  idClient: string | undefined
): RouteTransactionDescriptionDTO[] {
  return routeTransactionDescriptions.map((transactionDescription) => 
    { 
      const { id_product, price_at_moment } = transactionDescription;
      
      let price = price_at_moment;
      
      const productClass = mapProductClass.get(id_product)
      if (productClass) {
        price = productClass.getPrice(idLocation, idRouteDay, idClient);
      }
      
      return { ...transactionDescription, price_at_moment: price }
    }
  )
}

const salesLayout = () => {
  const params = useLocalSearchParams<typeSearchParams>();

  const {
    id_store_param,
    id_day_operation_dependent_param,
    id_route_transaction_param,
    is_selling_out_of_route,
    is_prospect_of_client_confirmation
  } = params as typeSearchParams;

  const printerService = di_container.resolve<BluetoothPrinterService>(BluetoothPrinterService);

  // Routing
  const router:Router = useRouter();

  // Redux context definitions
  const dispatch: AppDispatch = useDispatch();
  const productInventory      = useSelector((state: RootState) => state.productsInventory);
  const availableProducts     = useSelector((state: RootState) => state.products);
  const workDayInformation    = useSelector((state: RootState) => state.workDayInformation);
  const stores                = useSelector((state: RootState) => state.stores);
  const dayOperations         = useSelector((state: RootState) => state.dayOperations);
  const userSessionReduxState = useSelector((state: RootState) => state.user);
  const routeTransactionDescriptionTempReduxState = useSelector((state: RootState) => state.routeTransactionDescriptionTemp);

  // Use states
  /* States to store the current product according with their context. */
  // About transactions
  const [productDevolution, setProductDevolution] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [productReposition, setProductReposition] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [productSample, setProductSample] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [productSale, setProductSale] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [newRouteTransaction, setNewRouteTransaction] = useState<RouteTransactionDTO | null>(null);
  const [historicRouteTransaction, setHistoricRouteTransactions] = useState<RouteTransactionDTO[]>([]);
  const [userCoordinates, setUserCoordinates] = useState<Coordinates|null>(null)
  
  // Products
  const [productInventoryMap, setProductInventoryMap] = useState<Map<string, ProductInventoryDTO&ProductDTO> | undefined>(undefined); //<id_product_inventory, ProductInventoryDTO&ProductDTO>
  const [productClassMap, setProductClassMap] = useState<Map<string, ProductClass>>(new Map<string, ProductClass>()); // <id product, Product class>
  const [originalTransactionAmounts, setOriginalTransactionAmounts] = useState<Map<string, number>>(new Map()); // Track original amounts for edited transactions
  
  // Stores
  const [currentStore, setCurrentStore] = useState<StoreDTO | null>(null);
  
  // UI logic
  const [showYesNoVisitWithoutSelling, setShowYesNoVisitWithoutSelling] = useState<boolean>(false);
  const [isOperationAccepted, setIsOperationAccepted] = useState<boolean>(false);

  // Use refs
  const productDevolutionRef = useRef<RouteTransactionDescriptionDTO[]>([]);
  const productRepositionRef = useRef<RouteTransactionDescriptionDTO[]>([]);
  const productSampleRef = useRef<RouteTransactionDescriptionDTO[]>([]);
  const productSaleRef = useRef<RouteTransactionDescriptionDTO[]>([]);

  // Custom hooks
  const { refreshNetworkState } = useNetworkState();
  const { getMostAccurateCurrentUserLocation } = useCurrentLocation();

  /* States used in the logic of the layout. */
  const [startPaymentProcess, setStartPaymentProcess] = useState<boolean>(false);
  const [finishedSale, setFinishedSale] = useState<boolean>(false);
  const [resultSaleState, setResultSaleState] = useState<boolean>(true);

  // BackHandler now reads from refs (always latest)
  useEffect(() => {
    const backAction = (): boolean => {
      dispatch(setRouteTransactionDescription([
        ...productDevolutionRef.current,
        ...productRepositionRef.current,
        ...productSampleRef.current,
        ...productSaleRef.current
      ]));
      return false; // Allow default back behavior after saving
    };

    getUsersPosition();

    setpUpSalesLayout();
    setUpHistoricalData();

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, []); // Empty deps is fine now - refs always have latest values

  // Keep refs in sync with state
  useEffect(() => {
    productDevolutionRef.current = productDevolution;
  }, [productDevolution]);

  useEffect(() => {
    productRepositionRef.current = productReposition;
  }, [productReposition]);

  useEffect(() => {
    productSampleRef.current = productSample;
  }, [productSample]);

  useEffect(() => {
    productSaleRef.current = productSale;
  }, [productSale]);

  useEffect(() => {

  }, [])

  // -- Auxiliar functions --
  
  /**
   * Fetches current inventory from SQLite and returns a fresh map.
   * This ensures validation always uses the most up-to-date stock.
   */
  const getFreshInventoryMap = async (): Promise<Map<string, ProductInventoryDTO>> => {
    const retrieveCurrentShiftInventory = di_container.resolve<RetrieveCurrentShiftInventoryQuery>(RetrieveCurrentShiftInventoryQuery);
    const currentProductInventory = await retrieveCurrentShiftInventory.execute();
    return createMapProductInventoryWithProduct(currentProductInventory, availableProducts || []);
  };

  /**
   * Performs validation with current inventory and adjusted amounts for edited transactions.
   * When editing, adds back the original amounts that were subtracted from inventory.
   */
  const validateProductWithCurrentInventory = async (
    productsToCommit: RouteTransactionDescriptionDTO[],
    productSharingInventory: RouteTransactionDescriptionDTO[]
  ): Promise<RouteTransactionDescriptionDTO[]> => {
    const freshInventoryMap = await getFreshInventoryMap();
    
    // If editing an existing transaction, adjust inventory by adding back original amounts
    if (originalTransactionAmounts.size > 0) {
      for (const [idProductInventory, originalAmount] of originalTransactionAmounts) {
        if (freshInventoryMap.has(idProductInventory)) {
          const product = freshInventoryMap.get(idProductInventory)!;
          product.stock = (product.stock || 0) + originalAmount;
          freshInventoryMap.set(idProductInventory, product);
        }
      }
    }
    
    return productCommitedValidation(freshInventoryMap, productsToCommit, productSharingInventory);
  };

  const setpUpSalesLayout = async () => {
    let devolutionMovements:RouteTransactionDescriptionDTO[] = [];
    let repositionMovements:RouteTransactionDescriptionDTO[] = [];
    let sampleMovements:RouteTransactionDescriptionDTO[] = [];
    let saleMovements:RouteTransactionDescriptionDTO[] = [];
    let idClient: string|undefined = undefined;
    let idRouteDay: string|undefined = undefined;
    const productClassMap: Map<string, ProductClass> = new Map<string, ProductClass>();
    const originalAmounts: Map<string, number> = new Map();

    // Retrieving information needed for the set up process
    if(workDayInformation !== null) {
      idRouteDay = workDayInformation.id_route_day;
    }

    // Finding the current store and retrieving historic route transactions
    if(stores !== null) {
      const currentStore = stores.find((store) => store.id_store === id_store_param)
      if (currentStore) {
        idClient = currentStore.id_client
        setCurrentStore(currentStore)
        // Historic route transactions
      } else {
        setCurrentStore(null)
      }
    }

    // Setting up initial states for the sale layout.
    if (availableProducts !== null) {
      const retrieveCurrentShiftInventory = di_container.resolve<RetrieveCurrentShiftInventoryQuery>(RetrieveCurrentShiftInventoryQuery);
      const currentProductInventory = await retrieveCurrentShiftInventory.execute();
      const productInventoryMapLocal = createMapProductInventoryWithProduct(currentProductInventory, availableProducts)
      setProductInventoryMap(productInventoryMapLocal);

      // Creating product class for retrieving prices
      for (const [currentIdProductInventory, currentProductInventory] of productInventoryMapLocal) {
        productClassMap.set(
          currentProductInventory.id_product, 
          new ProductClass(currentProductInventory)
        )
      }

      setProductClassMap(productClassMap);


      if (id_route_transaction_param !== undefined) { // Start transaction from another route transaction.
        /*
          Note about the samples in the setup (06-21-26)
          
          Since samples is an strategy for sellings, this is not an operational
          action, so setting this field for a new transaction will not make sense.
        */
        const retrieve_route_transaction_by_id = di_container.resolve<RetrieveRouteTransactionByIDQuery>(RetrieveRouteTransactionByIDQuery);
        const routeTransactions = await retrieve_route_transaction_by_id.execute([ id_route_transaction_param ]);
  
        if (routeTransactions.length > 0) {
          const routeTransaction = routeTransactions[0];
          const { transaction_description } = routeTransaction;
          devolutionMovements = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType(transaction_description, DAY_OPERATIONS.product_devolution);
          repositionMovements = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType(transaction_description, DAY_OPERATIONS.product_reposition);
          saleMovements       = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType(transaction_description, DAY_OPERATIONS.sales);
          
          // Track original amounts for inventory adjustment when editing
          for (const movement of [...repositionMovements, ...saleMovements]) {
            const { id_product_inventory, amount } = movement;
            const existing = originalAmounts.get(id_product_inventory) || 0;
            originalAmounts.set(id_product_inventory, existing + amount);
          }
          
          dispatch(setRouteTransactionDescription(routeTransaction.transaction_description));
        } else { /* Do nothing: Route transaction doesn't have any movement. */}
      } else { // Start transaction from redux state
        if (routeTransactionDescriptionTempReduxState !== null) {
          devolutionMovements = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType([...routeTransactionDescriptionTempReduxState], DAY_OPERATIONS.product_devolution);
          repositionMovements = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType([...routeTransactionDescriptionTempReduxState], DAY_OPERATIONS.product_reposition);
          sampleMovements     = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType([...routeTransactionDescriptionTempReduxState], DAY_OPERATIONS.sample);
          saleMovements       = getRouteTransactionDescriptionsFromRouteTransactionOfParticularType([...routeTransactionDescriptionTempReduxState], DAY_OPERATIONS.sales);
        } else { /* Do nothing: There was not a previous route transaction movement. */ }
      }
      
      setOriginalTransactionAmounts(originalAmounts);

      setProductDevolution(
        getPricesForStartedRouteTransaction(
          devolutionMovements,
          productClassMap,
          id_store_param,
          idRouteDay,
          idClient,
        )
      );

      setProductReposition(
        getPricesForStartedRouteTransaction(
          productCommitedValidation(
            productInventoryMapLocal, 
            repositionMovements, 
            mergeProductToCommitFromDifferentContext(saleMovements, sampleMovements)
          ),
          productClassMap,
          id_store_param,
          idRouteDay,
          idClient,
        )
      );

      setProductSample(
        productCommitedValidation(
          productInventoryMapLocal, 
          sampleMovements, 
          mergeProductToCommitFromDifferentContext(repositionMovements, saleMovements)
        ),
      );

      setProductSale(
        getPricesForStartedRouteTransaction(
          productCommitedValidation(
            productInventoryMapLocal, 
            saleMovements, 
            mergeProductToCommitFromDifferentContext(repositionMovements, sampleMovements)
          ),
          productClassMap,
          id_store_param,
          idRouteDay,
          idClient,
        )
      );
    } else {
      Toast.show({
        type: 'error',
        text1: 'Error cargando información del inventario.',
        text2: 'Intenta recargar la pagina nuevamente.'});
    }
  }

  const getUsersPosition = () => {
    getMostAccurateCurrentUserLocation()
      .then((position) => {
        if (position !== null) {
          setUserCoordinates(new Coordinates(position.coords.latitude, position.coords.longitude));
        }
      })
      .catch((error) => {
        console.error('[GPS] Background GPS request failed:', error);
        // Silent fail on background request - will use guaranteed request at transaction time
      });
  }

  /**
   * Guarantees coordinates at transaction time with timeout.
   * Uses cached location if available, otherwise requests fresh coordinates.
   * @param timeoutMs - Timeout in milliseconds (default 10000ms)
   * @returns Coordinates or null if timeout/failure
   */
  const ensureUserCoordinatesWithTimeout = async (timeoutMs: number = 10000): Promise<Coordinates | null> => {
    return new Promise((resolve) => {
      let resolved = false;

      const timeoutHandle = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          console.warn('[GPS] Coordinate request timed out after', timeoutMs, 'ms');
          resolve(null);
        }
      }, timeoutMs);

      getMostAccurateCurrentUserLocation()
        .then((position) => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timeoutHandle);
            
            if (position !== null) {
              const coords = new Coordinates(position.coords.latitude, position.coords.longitude);
              setUserCoordinates(coords);
              console.log('[GPS] Successfully captured coordinates:', coords);
              resolve(coords);
            } else {
              console.warn('[GPS] Permission denied or location unavailable');
              resolve(null);
            }
          }
        })
        .catch((error) => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timeoutHandle);
            console.error('[GPS] Error requesting coordinates:', error);
            resolve(null);
          }
        });
    });
  }

  const setUpHistoricalData = async () => {
    // Retrieving historical data
    if (id_store_param) {
      const retrieveRouteTransactionsFromServer: RetrieveHistoricRouteTransactionByStoreQuery = container.resolve<RetrieveHistoricRouteTransactionByStoreQuery>(RetrieveHistoricRouteTransactionByStoreQuery);
      const retrieveRouteTransacionFromLocal: ListRouteTransactionsOfStoreQuery = container.resolve<ListRouteTransactionsOfStoreQuery>(ListRouteTransactionsOfStoreQuery);

      const routeTransactionFromLocal: RouteTransactionDTO[] = await retrieveRouteTransacionFromLocal.execute(id_store_param);
      
      if (routeTransactionFromLocal.length > 0) {
        setHistoricRouteTransactions(routeTransactionFromLocal)
      } else {
        if (await refreshNetworkState()) {
          const routeTransactionFromServer: RouteTransactionDTO[] = await retrieveRouteTransactionsFromServer.execute(id_store_param);
          setHistoricRouteTransactions(routeTransactionFromServer);
        } else {
          Toast.show({
            type: 'info',
            text1: 'No se ha podido recuperar la información historica de las ventas.',
            text2: 'Esta información es meramente informativa (sin efectos en la venta actual).'});
        }
      }
    }
  }

  const getPriceForAProduct = (item: ProductDTO, store: StoreDTO | null): number => {
    const { id_product } = item;
    const priceToFind = productClassMap.get(id_product);
    const idStore: string | undefined = store === null ? undefined : store.id_store;
    const idClient: string | undefined = store === null ? undefined : store.id_client;
    
    if(priceToFind === undefined) {
      Toast.show({
        type: 'error',
        text1: "Ha ocurrido un error inesperado, vuelve a cargar la pagina.", 
        text2: "Ha ocurrido un error inesperado, vuelve a cargar la pagina."});
      return 0;
    }

    return priceToFind.getPrice(idStore, workDayInformation?.id_route_day, idClient);
  }

  // Handlers
  const handleCancelSale = () => { 
    dispatch(clearRouteTransactionDescription());
    setIsOperationAccepted(false);
    router.back(); 
  };

  const handleOnGoBack = () => {
    dispatch(setRouteTransactionDescription([...productDevolution, ...productReposition, ...productSample, ...productSale]));
    setIsOperationAccepted(false);
    router.back(); 
  };

  const handleSalePaymentProcess = () => {
    /* Validating if the product reposition is valid */
    // TODO: Define if this validation will be needed.
    // if(!validatingIfRepositionIsValid(productReposition, productDevolution, productReposition)) {
    //   Toast.show({
    //     type: 'error',
    //     text1:'Reposición de producto invalida',
    //     text2: 'No puedes continuar hasta presentar una propuesta valida para la reposición de producto'});
    //   setStartPaymentProcess(false);
    // } else {
    // }
    if(
      productDevolution.length === 0 &&
      productReposition.length === 0 &&
      productSample.length === 0 &&
      productSale.length === 0
    ) {
      Toast.show({
        type: 'info',
        text1:'Sin movimientos',
        text2: 'Si no hay ningún movimiento, opta por "Visita sin venta"'}); 
      } else {
        setStartPaymentProcess(true);
      }
  };

  const handleVisitWithoutSelling = async () => {
    setShowYesNoVisitWithoutSelling(false);
    /* Avoiding re-executions */
    if (isOperationAccepted === true) return;
    setIsOperationAccepted(true);

    if (currentStore === null || workDayInformation === null) {
      Toast.show({
        type: 'error',
        text1:'Ha ocurrido un error.',
        text2: 'Vuelve a cargar la pagina para poder hacer esta operación.'});
        setIsOperationAccepted(false);
    } else {
      // Guarantee coordinates at transaction time with timeout
      let transactionCoordinates = userCoordinates; // Use cached coordinates if available
      
      if (transactionCoordinates === null) {
        console.log('[GPS] No cached coordinates available, requesting fresh coordinates...');
        Toast.show({
          type: 'info',
          text1:'Obteniendo ubicación del dispositivo...',
          text2: 'Por favor espere mientras capturamos su posición'
        });
        
        transactionCoordinates = await ensureUserCoordinatesWithTimeout(10000);
        
        if (transactionCoordinates === null) {
          console.warn('[GPS] Failed to capture coordinates - proceeding without GPS data');
          Toast.show({
            type: 'warn',
            text1:'No se pudo obtener la ubicación',
            text2: 'La operación continuará sin datos de GPS. Por favor, verifique los permisos de ubicación.'
          });
        } else {
          console.log('[GPS] Successfully captured coordinates at transaction time:', transactionCoordinates);
        }
      } else {
        console.log('[GPS] Using cached coordinates from page load:', transactionCoordinates);
      }

      const visitClientOutOfRouteCommand = di_container.resolve<VisitClientOutOfRouteUseCase>(VisitClientOutOfRouteUseCase);
      let id_day_operation_dependent:string|null = null;
      
      if (is_selling_out_of_route === '1') {
        const visitedClientOutOfRoute: DayOperationDTO|null = await visitClientOutOfRouteCommand.execute(id_store_param, workDayInformation.id_route_day, transactionCoordinates);
        if (visitedClientOutOfRoute !== null) {
          const { id_day_operation } = visitedClientOutOfRoute;
          id_day_operation_dependent = id_day_operation;
        }
      } else if (id_day_operation_dependent_param !== undefined) {
        id_day_operation_dependent = id_day_operation_dependent_param;
      } else if (dayOperations !== null) {
        const dayOperationDependent = dayOperations.find((dayOperation) => dayOperation.id_item === currentStore.id_store && (
                                                 dayOperation.operation_type === DAY_OPERATIONS.route_client_attention
                                              || dayOperation.operation_type === DAY_OPERATIONS.new_client_registration
                                              || dayOperation.operation_type === DAY_OPERATIONS.prospect_registration));

        if (dayOperationDependent !== undefined) {
          const { id_day_operation } = dayOperationDependent;
          id_day_operation_dependent = id_day_operation;
        }
      }
      
      const visitWithoutSelling = container.resolve<VisitClientWithoutMakeARouteTransactionUseCase>(VisitClientWithoutMakeARouteTransactionUseCase);
      const retrieveDayOperationQuery = di_container.resolve<RetrieveDayOperationQuery>(RetrieveDayOperationQuery);
      
      if (id_day_operation_dependent !== null) {
        await visitWithoutSelling.execute(currentStore.id_store, id_day_operation_dependent, workDayInformation.id_route_day, transactionCoordinates);
        const newDayOperationsList = await retrieveDayOperationQuery.execute();
        
        dispatch(setDayOperations(newDayOperationsList));
        dispatch(clearRouteTransactionDescription());
        
        Toast.show({
          type: 'success',
          text1:'Se a registrado la visita sin venta correctamente.',
          text2: ''});
      } else {
        Toast.show({
          type: 'error',
          text1:'Ha ocurrido un error.',
          text2: 'Continua con la siguiente tienda.'});
        setIsOperationAccepted(false);
      }

      router.replace('/routeOperationMenuLayout');
    }
  };

  /*
    According with the workflow of the application, it is not until the vendor confirms
    the payment method (and the extra steps that each payment method requires are done)
    that the sale is closed.
  */
  const handlePaySale = async (receivedCash:number, paymentMethod:PAYMENT_METHODS) => {
    /* Avoiding re-executions */
    if (isOperationAccepted === true) return;
    setIsOperationAccepted(true);

    const registerNewRouteTransactionCommand = di_container.resolve<RegisterNewRouteTransaction>(RegisterNewRouteTransaction);
    const visitClientOutOfRouteCommand = di_container.resolve<VisitClientOutOfRouteUseCase>(VisitClientOutOfRouteUseCase);
    const retrieveCurrentShiftInventory = di_container.resolve<RetrieveCurrentShiftInventoryQuery>(RetrieveCurrentShiftInventoryQuery);
    const confirmClientProscpectAsClient = di_container.resolve<ConfirmClientProspectAsClientUseCase>(ConfirmClientProspectAsClientUseCase);
    const listAllRegisterdStoresQuery = di_container.resolve<ListAllRegisterdStoresQuery>(ListAllRegisterdStoresQuery);
    
    const retrieveDayOperationQuery = di_container.resolve<RetrieveDayOperationQuery>(RetrieveDayOperationQuery);

    if (workDayInformation === null) {
      setIsOperationAccepted(false);
      Toast.show({
        type: 'error',
        text1:'No se ha cargado la información del dia correctamente.',
        text2: 'Reinicie la aplicación para que se configure la aplicación correctamente.'});
      return;
    }

    if (id_store_param === undefined) {
      setIsOperationAccepted(false);
      Toast.show({
        type: 'error',
        text1:'No se ha cargado correctamente la información del cliente.',
        text2: 'Reinicie la aplicación para que se configure la aplicación correctamente.'});
      return;
    }

    if (userSessionReduxState === null) {
      setIsOperationAccepted(false);
      Toast.show({
        type: 'error',
        text1:'Ha habido un error en la configuración de la sesión.',
        text2: 'No se pudo completar la venta, porfavor la aplicación.'});
      return;
    }

    if (id_day_operation_dependent_param === undefined 
    && is_selling_out_of_route === undefined 
    && is_prospect_of_client_confirmation === undefined) {
      setIsOperationAccepted(false);
      Toast.show({
        type: 'error',
        text1:'Ha habido un error en la configuración interna de la venta.',
        text2: 'No se pudo completar la venta, porfavor reinicie la aplicación.'});
      return;
    }

    Toast.show({
      type: 'info',
      text1:'Comenzando proceso para registrar la venta',
      text2: 'Iniciando proceso para registrar la venta'
    });
    
    try {
      // Guarantee coordinates at transaction time with timeout
      let transactionCoordinates = userCoordinates; // Use cached coordinates if available
      
      if (transactionCoordinates === null) {
        console.log('[GPS] No cached coordinates available, requesting fresh coordinates...');
        Toast.show({
          type: 'info',
          text1:'Obteniendo ubicación del dispositivo...',
          text2: 'Por favor espere mientras capturamos su posición'
        });
        
        transactionCoordinates = await ensureUserCoordinatesWithTimeout(10000);
        
        if (transactionCoordinates === null) {
          console.warn('[GPS] Failed to capture coordinates - proceeding without GPS data');
          Toast.show({
            type: 'warn',
            text1:'No se pudo obtener la ubicación',
            text2: 'La venta continuará sin datos de GPS. Por favor, verifique los permisos de ubicación.'
          });
        } else {
          console.log('[GPS] Successfully captured coordinates at transaction time:', transactionCoordinates);
        }
      } else {
        console.log('[GPS] Using cached coordinates from page load:', transactionCoordinates);
      }

      let id_day_operation_dependent: string|null = null;
      if (is_selling_out_of_route === '1') {
        const visitedClientOutOfRoute: DayOperationDTO|null = await visitClientOutOfRouteCommand.execute(id_store_param, workDayInformation.id_route_day, transactionCoordinates);
        if (visitedClientOutOfRoute !== null) {
          const { id_day_operation } = visitedClientOutOfRoute;
          id_day_operation_dependent = id_day_operation;
        }
      } else if (is_prospect_of_client_confirmation === '1') {
        
      } else if(id_day_operation_dependent_param !== undefined) {
        id_day_operation_dependent = id_day_operation_dependent_param;
      }

      if (id_day_operation_dependent === null) {
        Toast.show({
          type: 'error',
          text1:'No se pudo determinar la operación dependiente de la venta.',
          text2: 'No se pudo completar la venta, porfavor reinicie la aplicación.'});
        setIsOperationAccepted(false);
        return;
      }

      const newRouteTransaction = await registerNewRouteTransactionCommand.execute(
        [...productDevolution, ...productReposition, ...productSample, ...productSale],
        workDayInformation!,
        paymentMethod,
        receivedCash,
        id_store_param,
        id_day_operation_dependent,
        userSessionReduxState.id_vendor,
        transactionCoordinates
      );
      
      setNewRouteTransaction(newRouteTransaction);
      
      const { id_route_transaction } = newRouteTransaction;

      const resultOfConfirmation = await confirmClientProscpectAsClient.execute(id_store_param, id_route_transaction, productSale, transactionCoordinates);
      if (resultOfConfirmation === true) {
        Toast.show({
          type: 'info',
          text1:'Se ha confirmado el prospecto de cliente como nuevo cliente.',
          text2: ''});
      } else if(resultOfConfirmation === false) {
        Toast.show({
          type: 'info',
          text1:'No se ha confirmado el prospecto de cliente como nuevo cliente.',
          text2: 'Tiene que haber almenos una venta.'});
      } else {
        /* That means the prospect of client is not candidate to be confirmed.*/
      }
      
      const newDayOperationsList = await retrieveDayOperationQuery.execute();
      dispatch(setDayOperations(newDayOperationsList));

      const newInventory = await retrieveCurrentShiftInventory.execute();
      dispatch(setProductInventory(newInventory));

      const registeredStoresList = await listAllRegisterdStoresQuery.execute();
      dispatch(setStores(registeredStoresList));

      Toast.show({
        type: 'success',
        text1:'Se ha registrado la venta satisfactoriamente.',
        text2: 'Se ha registrado la venta satisfactoriamente.'});
        
      // Syncing with central database
      if (await refreshNetworkState()) {
        const syncingService = di_container.resolve<DataReplicationService>(DataReplicationService);
        syncingService.executeReplicationSession();
      }
      setFinishedSale(true);
      setResultSaleState(true);
    } catch (error) {
      setFinishedSale(true);
      setResultSaleState(true);
      setIsOperationAccepted(false);
      Toast.show({
        type: 'error',
        text1:'Hubo un problema durante el registro de la venta',
        text2: `${error}`});
    }
  }

  const handleOnSuccessfullCompletionSale = async () => {
    dispatch(clearRouteTransactionDescription());
    setIsOperationAccepted(false);
    router.replace('/routeOperationMenuLayout');
  };

  const handleOnFailedCompletionSale = () => {
    dispatch(clearRouteTransactionDescription());
    setIsOperationAccepted(false);
    router.push('/routeOperationMenuLayout'); 
  };

  const handlePrintTicket = async () => {
    if (productInventoryMap === undefined) {
      Toast.show({
        type: 'error',
        text1: 'No se pudo imprimir el ticket de la venta.',
        text2: 'Intenta recargar la pagina nuevamente.'});
      return;
    }

    if (!finishedSale) {
      if ((productDevolution.length === 0 
          && productReposition.length === 0 
          && productSample.length === 0 
          && productSale.length === 0)) {
        Toast.show({
          type: 'info',
          text1: 'No hay movimientos para imprimir el ticket de la venta.',
          text2: 'Agrega movimientos antes de intentar imprimir el ticket.'});
        return;
      }
    }

    try {      
      let storeToConsult:StoreDTO|undefined = undefined;
      let ticketToPrint: string = '';

      if (stores !== null) storeToConsult = stores.find((storeItem:StoreDTO) => storeItem.id_store === id_store_param);

      if (finishedSale) {          
          ticketToPrint = getTicket(
            productInventoryMap,
            productDevolution,
            productReposition,
            productSample,
            productSale,
            newRouteTransaction === null ? undefined : newRouteTransaction,
            storeToConsult,
            userSessionReduxState
          );
      } else {
        ticketToPrint = getTicket(
          productInventoryMap,
          productDevolution,
          productReposition,
          productSample,
          productSale,
          undefined, // At this point, the route transacion doesn't exist, it only exsits the movements of the route transaction.
          storeToConsult,
          userSessionReduxState
        );
      }

      // Set up printer
      await printerService.getConnectedPrinter();
      await printerService.printTicket(ticketToPrint);

    } catch(error) {
      Toast.show({
        type: 'error',
        text1:'Hubo un problema de conexión con la impresora.',
        text2: 'Verifica que la impresora este conectada e intenta nuevamente.'});
    }
  };

  const handleOnTryAgain = () => {
    setFinishedSale(false);
    setResultSaleState(false);
    setIsOperationAccepted(false);
  };

  // Handlers for adding product devolution.
  const handlerSetProductDevolution = (declaredProductDevolution: RouteTransactionDescriptionDTO[], item: ProductDTO&ProductInventoryDTO|null, amountToSet: number) => {
    if (declaredProductDevolution.length > 0) {
      /* That means that there is product devolution */
    } else {
      /* That means that there is not product devolution, so it is not possible to have product reposition */
      setProductReposition([]);
    }

    if (item === null) {
      setProductDevolution(declaredProductDevolution);
    } else {
      const { id_product, id_product_inventory, cost } = item;
      const price_at_moment:number = getPriceForAProduct(item, currentStore);
      const newRouteTransactionDescription:RouteTransactionDescriptionDTO = {
          id_route_transaction_description: '',
          price_at_moment: price_at_moment,
          cost_at_moment: cost,
          amount: amountToSet,
          created_at: new Date(),
          id_transaction_operation_type: DAY_OPERATIONS.product_devolution,
          id_product: id_product,
          id_route_transaction: '',
          id_product_inventory: id_product_inventory,
      };

      setProductDevolution(pushProductToCommitList(declaredProductDevolution, newRouteTransactionDescription))
    }

  }

  /*
    Handler that cares the outflow of product.
    It is not possible to sell product that you don't have
  */
  const handleSetProductReposition = async (productsToCommit: RouteTransactionDescriptionDTO[], item: ProductDTO&ProductInventoryDTO|null, amountToSet: number) => {
    if (productDevolution.length === 0)  {
      Toast.show({
        type: 'error',
        text1: "No puedes agregar una reposición de producto si no existe devolución", 
        text2: "Agrega una devolución de producto antes de agregar una reposición"});
      return;
    }
    
    if (item === null) {
      setProductReposition(
        await validateProductWithCurrentInventory(
          productsToCommit,
          mergeProductToCommitFromDifferentContext(productSale, productSample)
        ));
    } else {
      const { id_product, id_product_inventory, cost } = item;
      const price_at_moment:number = getPriceForAProduct(item, currentStore);
      const newRouteTransactionDescription:RouteTransactionDescriptionDTO = {
        id_route_transaction_description: '',
        price_at_moment: price_at_moment,
        cost_at_moment: cost,
        amount: amountToSet,
        created_at: new Date(),
        id_transaction_operation_type: DAY_OPERATIONS.product_reposition,
        id_product: id_product,
        id_route_transaction: '',
        id_product_inventory: id_product_inventory,
      };

      setProductReposition(
        await validateProductWithCurrentInventory(
          pushProductToCommitList(productsToCommit, newRouteTransactionDescription), 
          mergeProductToCommitFromDifferentContext(productSale, productSample)
        )
      );
    }
  };

  const handleSetSampleProduct = async (productsToCommit: RouteTransactionDescriptionDTO[], item: ProductDTO&ProductInventoryDTO|null, amountToSet: number) => {
    if (item === null) {
      setProductSample(
        await validateProductWithCurrentInventory(
          productsToCommit, 
          mergeProductToCommitFromDifferentContext(productSale, productReposition)
        ));
    } else {
      /*
        Business rule: 
        Samples are not charged to the client. 
        
        The reason is that this is method to let the client to test the product in his store with out incurring 
        in an expense.
      */
      const { id_product, id_product_inventory, cost } = item;
      const price_at_moment:number = 0;
      const newRouteTransactionDescription:RouteTransactionDescriptionDTO = {
          id_route_transaction_description: '',
          price_at_moment: price_at_moment,
          cost_at_moment: cost,
          amount: amountToSet,
          created_at: new Date(),
          id_transaction_operation_type: DAY_OPERATIONS.sample,
          id_product: id_product,
          id_route_transaction: '',
          id_product_inventory: id_product_inventory,
      };

      setProductSample(
        await validateProductWithCurrentInventory(
          pushProductToCommitList(productsToCommit, newRouteTransactionDescription), 
          mergeProductToCommitFromDifferentContext(productSale, productReposition)
        ));
    }
  };

  const handleSetSaleProduct = async (productsToCommit: RouteTransactionDescriptionDTO[], item: ProductDTO&ProductInventoryDTO|null, amountToSet: number) => {    
    if (item === null) {
      setProductSale(
        await validateProductWithCurrentInventory(
          productsToCommit, 
          mergeProductToCommitFromDifferentContext(productSample, productReposition)
        ));
    } else {
      const { id_product, id_product_inventory, cost, product_name } = item;
      const price_at_moment:number = getPriceForAProduct(item, currentStore);
      const newRouteTransactionDescription:RouteTransactionDescriptionDTO = {
          id_route_transaction_description: '',
          price_at_moment: price_at_moment,
          cost_at_moment: cost,
          amount: amountToSet,
          created_at: new Date(),
          id_transaction_operation_type: DAY_OPERATIONS.sales,
          id_product: id_product,
          id_route_transaction: '',
          id_product_inventory: id_product_inventory,
        };

        setProductSale(
          await validateProductWithCurrentInventory(
            pushProductToCommitList(productsToCommit, newRouteTransactionDescription), 
            mergeProductToCommitFromDifferentContext(productSample, productReposition)
          ));
    }
  };

  return (
    finishedSale === false ?
      <SafeAreaView style={tw`flex-1`}>
        <ActionDialog 
          visible={showYesNoVisitWithoutSelling}
          onAcceptDialog={ () => { handleVisitWithoutSelling() } }
          onDeclinedialog={() => { setShowYesNoVisitWithoutSelling(false); }}
        >
          <Text style={tw`text-lg text-black align-middle`}>¿Estas seguro de continuar?</Text>
        </ActionDialog>
        <KeyboardAvoidingView 
          style={tw`flex-1`} 
          behavior='padding' 
          keyboardVerticalOffset={10}
          >
        {
          productInventoryMap === undefined ?
          // <View style={tw`w-full h-full flex flex-1 justify-center items-center`}>
          //   <Text>Cargando información del inventario...</Text>
          // </View>
          <ActivityIndicator />
          :
          <ScrollView
            nestedScrollEnabled={true}
            style={tw`w-full flex flex-col`}>
              {/*
                This dialog contais the process for finishing a sale.
                Steps:
                  1- Choose a payment method.
                  2- Client pays according to its selection.
              */}
              <PaymentProcess
                transactionIdentifier   = { workDayInformation?.id_work_day || '' }
                totalToPay              = { getGreatTotal(productDevolution, productSample, productReposition, productSale) }
                paymentProcess          = { startPaymentProcess }
                onCancelPaymentProcess  = { setStartPaymentProcess }
                onPaySale               = {(receivedCash:number, paymnetMethod:PAYMENT_METHODS) => handlePaySale(receivedCash, paymnetMethod)}/>
            <View style={tw`w-full flex flex-1 flex-col items-center justify-center`}>
              <View style={tw`my-3 w-full flex flex-row justify-center items-center`}>
                <MenuHeader 
                  id_store={id_store_param}
                  onGoBack={handleOnGoBack}
                  />
              </View>
              { historicRouteTransaction.length > 0 &&
                <SummarizeHistoricRouteTransaction 
                  routeTransactions={historicRouteTransaction}
                  productInventoryMap={productClassMap}
                />
              }
              <View style={tw`flex flex-row w-11/12 border border-solid mt-2`} />
              <View style={tw`w-full flex flex-row`}>
                <TableProduct
                  avialableProducts   = { availableProducts || [] }
                  productInventory    = { productInventory || [] }
                  commitedProducts    = { productDevolution }
                  setCommitedProduct  = { handlerSetProductDevolution }
                  sectionTitle        = {'Devolución de producto'}
                  sectionCaption      = {'(Precios consultados al día de la venta)'}
                  totalMessage        = {'Total devolución:'}
                  />
              </View>
              <View style={tw`w-full flex flex-row`}>
                <TableProduct
                  avialableProducts   = { availableProducts || [] }
                  productInventory    = { productInventory || [] }
                  commitedProducts    = { productReposition }
                  setCommitedProduct  = { handleSetProductReposition }
                  sectionTitle        = { 'Reposición de producto' }
                  sectionCaption      = { '(Precios actuales tomados para la reposición)' }
                  totalMessage        = { 'Total reposición:' }
                  />
              </View>
              <View style={tw`w-11/12 flex flex-row justify-end`}>
                <SubtotalLine
                  description     = { getMessageForProductDevolutionOperation(productDevolution, productReposition) }
                  total           = { getProductDevolutionBalanceWithoutNegativeNumber(productDevolution, productReposition) }
                  fontStyle       = {'font-bold text-lg'}/>
              </View>
              <View style={tw`flex flex-row w-11/12 border border-solid mt-2`} />
              <View style={tw`w-full flex flex-row`}>
                <TableProduct
                  avialableProducts   = { availableProducts || [] }
                  productInventory    = { productInventory || [] }
                  commitedProducts    = { productSale }
                  setCommitedProduct  = { handleSetSaleProduct }
                  sectionTitle        = { 'Productos para vender' }
                  sectionCaption      = { '' }
                  totalMessage        = { 'Total de la venta:' }
                  />
              </View>
              <View style={tw`w-full flex flex-row`}>
                <TableProduct
                  avialableProducts   = { availableProducts || [] }
                  productInventory    = { productInventory || [] }
                  commitedProducts    = { productSample }
                  setCommitedProduct  = { handleSetSampleProduct }
                  sectionTitle        = { 'Cortesias' }
                  sectionCaption      = { '' }
                  totalMessage        = { 'Total cortesia' }
                  />
              </View>
               <View style={tw`w-full flex flex-row justify-center my-5`}>
                <SaleSummarize
                  productsDevolution  = { productDevolution }
                  productsReposition  = { productReposition }
                  productsSample      = { productSample }
                  productsSale        = { productSale }
                  productInventoryMap = { productInventoryMap }/>
              </View>
            </View>
            <View style={tw`w-full flex flex-row justify-center my-3`}>
              <ProjectButton
                title={'Imprimir ticket'}
                onPress={() => { handlePrintTicket() }}
                buttonVariant={'primary'}
                buttonStyle={tw`h-14 max-w-32 rounded flex flex-row basis-1/2  justify-center items-center`}/>
            </View>
            <ConfirmationBand
              textOnAccept    = { 'Continuar' }
              textOnCancel    = { 'Cancelar operación' }
              handleOnAccept  = { handleSalePaymentProcess }
              handleOnCancel  = { handleCancelSale }/>
            <View style={tw`w-full flex flex-row justify-center my-3`}>
              <ProjectButton
                title={'Visita sin venta'}
                onPress={() => { setShowYesNoVisitWithoutSelling(true) }}
                buttonVariant={'indigo'}
                buttonStyle={tw`h-14 max-w-32 rounded flex flex-row basis-1/2  justify-center items-center`}/>
            </View>
            <View style={tw`flex flex-row mt-10`} />
          </ScrollView> 
        }
        </KeyboardAvoidingView>
      </SafeAreaView>
      :
      <SafeAreaView>
        <ResultSale
          onSuccessfullCompletion = { handleOnSuccessfullCompletionSale }
          onPrintTicket           = { handlePrintTicket }
          onFailedCompletion      = { handleOnFailedCompletionSale }
          onTryAgain              = { handleOnTryAgain }
          resultSaleState         = { resultSaleState } />
      </SafeAreaView>
  );
};

export default salesLayout;
