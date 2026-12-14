// Libraries
import React, { JSX, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View, ScrollView, Text, BackHandler, Pressable, KeyboardAvoidingView } from 'react-native';
import tw from 'twrnc';
import { Router, useRouter, useLocalSearchParams } from 'expo-router';

// Redux context
import { useSelector, useDispatch } from 'react-redux';
import { RootState, AppDispatch } from '@/redux/store';
import { clearStores, setStores } from '@/redux/slices/storesSlice';
import { clearProducts, setProducts } from '@/redux/slices/productSlice';
import { clearDayOperations, setDayOperations } from '@/redux/slices/dayOperationsSlice';
import { clearWorkDayInformation, setWorkDayInformation } from '@/redux/slices/workdayInformation';
import { clearProductInventory, setProductInventory } from '@/redux/slices/productsInventorySlice';
import { setTemporalInventoryOperationDescription, clearTemporalInventoryOperationDescription } from '@/redux/slices/inventoryOperationDescriptionTempSlice';

// Components
import Toast from 'react-native-toast-message';
import Icon from 'react-native-vector-icons/FontAwesome';
import { SafeAreaView } from 'react-native-safe-area-context';
import RouteHeader from '@/components/shared-components/RouteHeader';
import ActionDialog from '@/components/shared-components/ActionDialog';
import TableCashReception from '@/components/inventory-components/TableCashReception';
import VendorConfirmation from '@/components/inventory-components/VendorConfirmation';
import TableInventoryOperations from '@/components/inventory-components/TableInventoryOperation';
import TableInventoryVisualization from '@/components/inventory-components/TableInventoryOperationVisualization';
import TableRouteTransactionProductVisualization from '@/components/inventory-components/TableRouteTransactionProductVisualization';
import TableProductDevolutionInventoryOperationVisualization from '@/components/inventory-components/TableProductDevolutionInventoryOperationVisualization';

// UI interfaces
import {
  ICurrency,
 } from '@/interfaces/interfaces';

// Interfaces
import { LocalDatabaseService } from '@/src/core/interfaces/LocalDatabaseService';

// Utils
import { initialMXNCurrencyState, } from '@/utils/inventoryOperations';

// Enums
import { DAY_OPERATIONS } from '@/src/core/enums/DayOperations';
import { ROUTE_TRANSACTION_STATE } from '@/src/core/enums/RouteTransactionState';

// DI container
import { TOKENS } from '@/src/infrastructure/di/tokens';
import { container, container as di_container } from '@/src/infrastructure/di/container';

// Use cases
import ListAllProductOfCompany from '@/src/application/queries/ListAllProductOfCompany';
import StartWorkDayUseCase from '@/src/application/commands/StartShiftDayUseCase';
import CancelInventoryOperationUseCase from '@/src/application/commands/CancelInventoryOperationUseCase';
import RegisterRestockOfProductUseCase from '@/src/application/commands/RegisterRestockOfProductUseCase';
import RegisterProductDevolutionUseCase from '@/src/application/commands/RegisterProductDevolutionUseCase';
import RegisterFinalShiftInventoryUseCase from '@/src/application/commands/RegisterFinalShiftInventoryUseCase';
import DetermineIfInventoryOperationCancelableUseCase from '@/src/application/commands/DetermineIfInventoryOperationCancelableUseCase';
import DetermineTypeOperationForStartingFromAnotherTypeOperationUseCase from '@/src/application/commands/DetermineTypeOperationForStartingFromAnotherTypeOperationUseCase';

// Queries
import RetrieveDayOperationQuery from '@/src/application/queries/RetrieveDayOperationQuery';
import ListAllRegisterdStoresQuery from '@/src/application/queries/ListAllRegisterdStoresQuery';
import ListAllRegisteredProductQuery from '@/src/application/queries/ListAllRegisteredProductQuery';
import ListAllRouteTransactionsQuery from '@/src/application/queries/ListAllRouteTransactionsQuery';
import ListAllInventoryOperationsQuery from '@/src/application/queries/ListAllInventoryOperationsQuery';
import RetrieveCurrentShiftInventoryQuery from '@/src/application/queries/RetrieveCurrentShiftInventoryQuery';
import RetrieveInventoryOperationByIDQuery from '@/src/application/queries/RetrieveInventoryOperationByIDQuery';
import RetrieveCurrentWorkdayInformationQuery from '@/src/application/queries/RetrieveCurrentWorkdayInformationQuery';

// Mapper and DTOs
import ProductDTO from '@/src/application/dto/ProductDTO';
import StoreDTO from '@/src/application/dto/StoreDTO';
import DayOperationDTO from '@/src/application/dto/DayOperationDTO';
import RouteTransactionDTO from '@/src/application/dto/RouteTransactionDTO';
import ProductInventoryDTO from '@/src/application/dto/ProductInventoryDTO';
import InventoryOperationDTO from '@/src/application/dto/InventoryOperationDTO';
import WorkDayInformationDTO from '@/src/application/dto/WorkdayInformationDTO';
import RouteTransactionDescriptionDTO from '@/src/application/dto/RouteTransactionDescriptionDTO';
import InventoryOperationDescriptionDTO from '@/src/application/dto/InventoryOperationDescriptionDTO';

// Data source
import { SQLiteDataSource } from '@/src/infrastructure/datasources/SQLiteDataSource';

// Utils
import { formatNumberAsAccountingCurrency } from '@/utils/string/utils';
import { getTitleDayOperation, orderDayOperationsForDisplaying } from '@/utils/day-operation/utils'; 
import { getTotalAmountFromCashInventory, determineIfExistsOperationDescriptionMovement } from '@/utils/inventory/utils';
import { getInventoryOperationDescriptionsOfActiveInventoryOperationsByTypeOfOperations, getRouteTransactionDescriptionsOfActiveTransactionsByTypeOfOperations } from '@/utils/product-inventory/utils';

// Classes
import ProductClass from '@/classes/ProductClass';

// Services
import DataReplicationService from '@/src/infrastructure/services/DataReplicationService';

// Custom hooks
import useNetworkState from '@/hooks/useNetworkState';
import EMBEDDED_TABLES from '@/src/infrastructure/database/embeddedTables';
import CopyAndPasteInventoryOperation from '@/components/inventory-components/CopyAndPasteInventoryOperation';

// Auxiliar functions
function getTextForConfirmationDialog(idTypeOperation: DAY_OPERATIONS): string {
  let text:string = "";
  switch (idTypeOperation) {
    case DAY_OPERATIONS.start_shift_inventory || DAY_OPERATIONS.end_shift_inventory:
      text = 'Puede ser que estes olvidando registrar algún producto o cantidad de dinero.';
      break;
    case DAY_OPERATIONS.consult_inventory:
      text = 'Se revertirán los cambios realizados en el inventario.';
      break;
    case DAY_OPERATIONS.restock_inventory:
      text = 'Puede ser que estes olvidando registrar algún producto.';
      break;
    default:
      text = '';
      break;
  }

  return text;
}

function determineComponentForInventoryCancelation(inventoryOperation: InventoryOperationDTO):JSX.Element {
  const { state } = inventoryOperation;
  if (state === 1) {
    return <View/>;
  } else {
    return <Text style={tw`text-center text-black text-base italic font-bold`}> Operación cancelada</Text>
  }
}

function determineTextOfCashInventoryVisualization(inventoryOperation: InventoryOperationDTO, workdayInformation: WorkDayInformationDTO):string {
  const { state, id_inventory_operation_type } = inventoryOperation;
  let text:string = '';

  if (state === 0) text = '';
  else {
    // if (id_inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
    //   text = `Dinero llevado al inicio de la ruta: ${formatNumberAsAccountingCurrency(workdayInformation.start_petty_cash)}`;
    // } else 
      if (id_inventory_operation_type === DAY_OPERATIONS.end_shift_inventory) {
      text += ` Dinero regresado al final de la ruta: ${formatNumberAsAccountingCurrency(workdayInformation.final_petty_cash ? workdayInformation.final_petty_cash : 0)}`;
    } else {
      text = '';
    }
  }

  return text;
}

const doesAnActiveOperationTypeExist = async(dayOperations: DayOperationDTO[], operation_type: DAY_OPERATIONS):Promise<boolean> => {
  const productDevolutionOperationIds:string[] = [];
  let isProductDevolutionDone:boolean = false;


  // Verify if there is already an 'active' product devolution inventory.
  for (const dayOperation of dayOperations) { 
    if(dayOperation.operation_type === operation_type) {
      const { id_item } = dayOperation;
      productDevolutionOperationIds.push(id_item);
    }
  }

  const retrieveInventoryOperationQuery = di_container.resolve<RetrieveInventoryOperationByIDQuery>(RetrieveInventoryOperationByIDQuery);
  

  const productDevolutionOperations:InventoryOperationDTO[] = await retrieveInventoryOperationQuery.execute(productDevolutionOperationIds);

  for (const inventoryOperation of productDevolutionOperations) {
    const { state } = inventoryOperation;
    if (state === 1) {
      isProductDevolutionDone = true;
      break;
    }
  }

  return isProductDevolutionDone;
}

type typeSearchParams = {
  inventory_operation_type: string;
  id_inventory_operation?: string;
  inventory_operation_method?: string; // 1 = manual method, 2 = admin registration method
}

const inventoryOperationLayout = () => {
  const params = useLocalSearchParams<typeSearchParams>();

  const { 
    inventory_operation_type,
    id_inventory_operation,
    inventory_operation_method,
  } = params as typeSearchParams;


  // Defining redux context
  const dispatch:AppDispatch = useDispatch();
  const route = useSelector((state: RootState) => state.route);
  const routeDay = useSelector((state: RootState) => state.routeDay);
  const productsInventoryReduxState = useSelector((state: RootState) => state.productsInventory);
  const workDayInformation = useSelector((state: RootState) => state.workDayInformation);
  const dayOperationReduxState = useSelector((state: RootState) => state.dayOperations);
  const userSessionReduxState = useSelector((state: RootState) => state.user);
  const inventoryDescriptionsTempReduxState = useSelector((state: RootState) => state.inventoryOperationDescriptionTemp);
    
  // Routing
  const router:Router = useRouter();

  // Defining states
  // States to store inventory movements and cash inventory
  const [cashInventory, setCashInventory] = useState<ICurrency[]>(initialMXNCurrencyState());
  const [inventoryOperationMovements, setInventoryOperationMovements] = useState<InventoryOperationDescriptionDTO[]>([]);

  // States related to recommendation.
  const [suggestedInventory, setSuggestedInventory] = useState<ProductInventoryDTO[]>([]);

  // States related to inventory operation.
  const [currentShiftInventory, setCurrentShiftInventory] = useState<ProductInventoryDTO[]>([]);

  // States related to consult inventory operation
  const [initialShiftInventory, setInitialShiftInventory] = useState<InventoryOperationDescriptionDTO[]>([]);
  const [restockInventories, setRestockInventories] = useState<InventoryOperationDescriptionDTO[][]>([]);
  const [devolutionInventory, setDevolutionInventory] = useState<InventoryOperationDescriptionDTO[]>([]);
  const [finalShiftInventory, setFinalShiftInventory] = useState<InventoryOperationDescriptionDTO[]>([]);
  const [productRepositionTransactions, setProductRepositionTransactions] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [productSampleTransactions, setProductSampleTransactions] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [productSoldTransactions, setProductSoldTransactions] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [productDevolutionTransactions, setProductDevolutionTransactions] = useState<RouteTransactionDescriptionDTO[]>([]);
  const [inventoryWithdrawal, setInventoryWithdrawal] = useState<boolean>(false);
  const [inventoryOutflow, setInventoryOutflow] = useState<boolean>(false);
  const [finalOperation, setFinalOperation] = useState<boolean>(false);
  const [issueInventory, setIssueInventory] = useState<boolean>(false);
  const [isInventoryCancelable, setIsInventoryCancelable] = useState<boolean>(false);
  const [routeTransactions, setRouteTransactions] = useState<RouteTransactionDTO[]>([]);
  const [storesToConsult, setStoresToConsult] = useState<StoreDTO[]>([]);
  const [orderedStoreForPrinting, setOrderedStoreForPrinting] = useState<DayOperationDTO[]>([]);
  const [productClassMap, setProductClassMap] = useState<Map<string, ProductClass>>(new Map<string, ProductClass>()); // id product, Product class

  // States related to UI logic
  const [showDialog, setShowDialog] = useState<boolean>(false);
  const [showWaitingScreen, setShowWaitingScreen] = useState<boolean>(false);
  const [isInventoryAccepted, setIsInventoryAccepted] = useState<boolean>(false);
  const [availableProducts, setAvailableProducts] = useState<ProductDTO[]>([]);
  const [inventoryOperationToConsult, setInventoryOperationToConsult] = useState<InventoryOperationDTO | null>(null);

  // Refs
  const inventoryOperationMovementsRef = useRef<InventoryOperationDescriptionDTO[]>([]);

  // Custom hooks
  const { refreshNetworkState } = useNetworkState();


  // Use effect operations
  useEffect(() => {
    setEnvironmentForInventoryOperation();
  }, []);

  useEffect(() => {
    inventoryOperationMovementsRef.current = inventoryOperationMovements
  }, [inventoryOperationMovements]);

  useEffect(() => {
    // Mirror in-screen cancel/back behavior when user presses native Android back.
    const backAction = () => {
      if (inventory_operation_type !== DAY_OPERATIONS.consult_inventory) {
        dispatch(setTemporalInventoryOperationDescription(inventoryOperationMovementsRef.current));
      }

      if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
        router.replace('/routeSelectionLayout');
      } else {
        router.replace('/routeOperationMenuLayout');
      }
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [dispatch, inventory_operation_type, inventoryOperationMovements, router]);


  // ======= Auxiliar functions ======
  const setEnvironmentForInventoryOperation = async () => {
    let availableProductsForInventoryOperation: ProductDTO[] = []
    let auxiliarProductClassMap: Map<string, ProductClass> = new Map<string, ProductClass>();

    // TODO: Validate if this sqlite initialization is actually useful.
    const sqliteDataSource = container.resolve<SQLiteDataSource>(TOKENS.SQLiteDataSource);
    await sqliteDataSource.initialize();
  
    // Initializing local database
    const getProductOfCompany = di_container.resolve<ListAllProductOfCompany>(ListAllProductOfCompany);
    const getProductsAllRegisterdProductsQuery = di_container.resolve<ListAllRegisteredProductQuery>(ListAllRegisteredProductQuery);
    const retrieveCurrentShiftInventoryQuery = di_container.resolve<RetrieveCurrentShiftInventoryQuery>(RetrieveCurrentShiftInventoryQuery);
    const retrieveInventoryOperationByIDQuery = di_container.resolve<RetrieveInventoryOperationByIDQuery>(RetrieveInventoryOperationByIDQuery);  
    const determineIfInventoryOperationCancelableUseCase = di_container.resolve<DetermineIfInventoryOperationCancelableUseCase>(DetermineIfInventoryOperationCancelableUseCase);
    const listInventoryOperationsQuery = di_container.resolve<ListAllInventoryOperationsQuery>(ListAllInventoryOperationsQuery);
    const listAllRouteTransactionsQuery = di_container.resolve<ListAllRouteTransactionsQuery>(ListAllRouteTransactionsQuery);
    const listRegisteredStoresQuery = di_container.resolve<ListAllRegisterdStoresQuery>(ListAllRegisterdStoresQuery);

    // Internet validation
    const hasInternetConnection = await refreshNetworkState();

    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory && !hasInternetConnection) {
      /*
        Business rule:
        The user has to have internet at moment of starting a new workday.

        It's when the user performs an start shift inventory when the workday itself is created, so to ensure that the 
        user is retrieving the last changes and to avoid problems with the synchronization process, the user needs to have internet connection at moment 
        of starting a new workday.
      */
      Toast.show({
        type: 'error',
        text1: 'Se necesita internet para hacer un inventario de inicio de ruta.',
        text2: 'Asegurate de tener conexión a internet o intenta usar datos.',
      });
      dispatch(setTemporalInventoryOperationDescription(inventoryOperationMovements));
      router.replace(`/selectionInventoryOperationMethodLayout?inventory_operation_type=${DAY_OPERATIONS.start_shift_inventory}`);
      return;
    }

    if (hasInternetConnection) {
      try {
        availableProductsForInventoryOperation = await getProductOfCompany.execute();
      } catch (error) {
        Toast.show({
          type: 'info',
          text1: 'No se pudo establecer comunicación con el servidor. Por lo tanto usar inforamción local.',
          text2: 'Puede ser que no veas los ultimos cambios realizados por la administración.',
        });
      availableProductsForInventoryOperation = await getProductsAllRegisterdProductsQuery.execute();
      }
    } else {
      Toast.show({
        type: 'info',
        text1: 'Estas haciendo la operación sin internet.',
        text2: 'Puede ser que no veas los ultimos cambios realizados por la administración.',
      });
      availableProductsForInventoryOperation = await getProductsAllRegisterdProductsQuery.execute();
    }
    
    let inventoryOperationToConsult:InventoryOperationDTO[] = [];
    let isCancelable: boolean = false;

    // Creating product class for retrieving prices
    for (const currentProduct of availableProductsForInventoryOperation) {
      auxiliarProductClassMap.set(
        currentProduct.id_product, 
        new ProductClass(currentProduct)
      )
    }

    setProductClassMap(auxiliarProductClassMap);
    
    // Information needed for starting an inventory operation from another one.
    if (id_inventory_operation === undefined) {
      inventoryOperationToConsult = [];
    } else {
      if (inventory_operation_method === '2') {
        inventoryOperationToConsult = [];
      } else {
        inventoryOperationToConsult = await retrieveInventoryOperationByIDQuery.execute([ id_inventory_operation ]);
        isCancelable = await determineIfInventoryOperationCancelableUseCase.execute(id_inventory_operation);
      }
    }
    
    // Validations for inventory operations
    if (inventory_operation_type === DAY_OPERATIONS.restock_inventory 
    ||  inventory_operation_type === DAY_OPERATIONS.end_shift_inventory) {
      if (productsInventoryReduxState === null) {
        Toast.show({
          type: 'error',
          text1: 'Error al iniciar operación de inventario.',
          text2: 'No fue posible recuperar el inventario actual del vendedor, intente nuevamente.',
        });

        router.replace('/routeOperationMenuLayout');
        return;
      }
    }

    // Validations for consult inventory operation
    if (inventory_operation_type === DAY_OPERATIONS.consult_inventory) {
      if (inventoryOperationToConsult.length === 0) {
        Toast.show({
          type: 'error',
          text1: 'Error al consultar la operación de inventario.',
          text2: 'No fue posible obtener la operación de inventario, intente nuevamente.',
        });
        router.replace('/routeOperationMenuLayout');
        return;
      }
    }
    
    if (inventory_operation_type === DAY_OPERATIONS.consult_inventory) { 
      setIsInventoryCancelable(isCancelable);
      setInventoryOperationToConsult(inventoryOperationToConsult[0]);
      const { id_inventory_operation_type, inventory_operation_descriptions  } = inventoryOperationToConsult[0];
      setInventoryWithdrawal(false);
      setInventoryOutflow(false);
      setFinalOperation(false);
      setIssueInventory(false);
      if (id_inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
        setAvailableProducts(availableProductsForInventoryOperation);
        setInitialShiftInventory(inventory_operation_descriptions)
        setRestockInventories([]);
        setDevolutionInventory([]);
        setFinalShiftInventory([]);
        setProductRepositionTransactions([]);
        setProductSampleTransactions([]);
        setProductSoldTransactions([]);
      } else if (id_inventory_operation_type === DAY_OPERATIONS.restock_inventory) {
        setAvailableProducts(availableProductsForInventoryOperation);
        setInitialShiftInventory([])
        setRestockInventories([inventory_operation_descriptions]);
        setDevolutionInventory([]);
        setFinalShiftInventory([]);
        setProductRepositionTransactions([]);
        setProductSampleTransactions([]);
        setProductSoldTransactions([]);
      } else if (id_inventory_operation_type === DAY_OPERATIONS.product_devolution_inventory) {
        setAvailableProducts(availableProductsForInventoryOperation);
        setInitialShiftInventory([])
        setRestockInventories([]);
        setDevolutionInventory(inventory_operation_descriptions);
        setFinalShiftInventory([]);
        setProductRepositionTransactions([]);
        setProductSampleTransactions([]);
        setProductSoldTransactions([]);
      } else if (id_inventory_operation_type === DAY_OPERATIONS.end_shift_inventory) {
        if (dayOperationReduxState === null) {
          Toast.show({
            type: 'error',
            text1: 'Error al consultar la operación de inventario.',
            text2: 'No fue posible obtener la operación de inventario, intente nuevamente.',
          });
          router.replace('/routeOperationMenuLayout');
          return;
        }

        // Retrieve current work day
        if (workDayInformation === null) {
          Toast.show({
            type: 'error',
            text1: 'Error al consultar la operación de inventario.',
            text2: 'No se ha cargado correctamente la información del día. Cierre sesión he intente nuevamente.',
          });
          router.replace('/routeOperationMenuLayout');
          return;
        }
        
        const { id_work_day } = workDayInformation;

        const allRouteTransactions:RouteTransactionDTO[] = await listAllRouteTransactionsQuery.execute([ id_work_day ]);
        const allInventoryOperations: InventoryOperationDTO[] = await listInventoryOperationsQuery.execute();
        const startInventoryOperationDescriptions: InventoryOperationDescriptionDTO[][] = getInventoryOperationDescriptionsOfActiveInventoryOperationsByTypeOfOperations(allInventoryOperations, DAY_OPERATIONS.start_shift_inventory);
        const restockInventoryOperationsDescriptions: InventoryOperationDescriptionDTO[][] = getInventoryOperationDescriptionsOfActiveInventoryOperationsByTypeOfOperations(allInventoryOperations, DAY_OPERATIONS.restock_inventory);
        const devolutionInventoryOperationsDescriptions: InventoryOperationDescriptionDTO[][] = getInventoryOperationDescriptionsOfActiveInventoryOperationsByTypeOfOperations(allInventoryOperations, DAY_OPERATIONS.product_devolution_inventory);
        const allActiveRouteTransactions: RouteTransactionDTO[] = allRouteTransactions.filter((transaction: RouteTransactionDTO) => transaction.state === ROUTE_TRANSACTION_STATE.ACTIVE);

        setAvailableProducts(availableProductsForInventoryOperation);
        setInitialShiftInventory(startInventoryOperationDescriptions[0] ?? []);
        setRestockInventories(restockInventoryOperationsDescriptions);
        setDevolutionInventory(devolutionInventoryOperationsDescriptions[0] ?? []);
        setFinalShiftInventory([]);
        setFinalShiftInventory(inventory_operation_descriptions);
        setProductRepositionTransactions(getRouteTransactionDescriptionsOfActiveTransactionsByTypeOfOperations(allActiveRouteTransactions, DAY_OPERATIONS.product_reposition));
        setProductSampleTransactions(getRouteTransactionDescriptionsOfActiveTransactionsByTypeOfOperations(allActiveRouteTransactions, DAY_OPERATIONS.sample));
        setProductSoldTransactions(getRouteTransactionDescriptionsOfActiveTransactionsByTypeOfOperations(allActiveRouteTransactions, DAY_OPERATIONS.sales));
        setProductDevolutionTransactions(getRouteTransactionDescriptionsOfActiveTransactionsByTypeOfOperations(allActiveRouteTransactions, DAY_OPERATIONS.product_devolution));
        setRouteTransactions(allActiveRouteTransactions);
        setStoresToConsult(await listRegisteredStoresQuery.execute());        
        setOrderedStoreForPrinting(orderDayOperationsForDisplaying([...dayOperationReduxState]));
        setInventoryWithdrawal(true);
        setInventoryOutflow(true);
        setFinalOperation(true);
        setIssueInventory(true);
      }


    } else if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
      /* Dispose the list of product and let the user to introduce the inventory movement. */

      // Looking for all the products available for the company
      setAvailableProducts(availableProductsForInventoryOperation);

      // TODO: set suggested inventory for start shift inventory

      setInventoryWithdrawal(true);
      setInventoryOutflow(true);
      setFinalOperation(true);
      setIssueInventory(true);      
    } else if (inventory_operation_type === DAY_OPERATIONS.restock_inventory) {
      setCurrentShiftInventory(productsInventoryReduxState!);
      setAvailableProducts(availableProductsForInventoryOperation);
      setSuggestedInventory([]);      
    } else if (inventory_operation_type === DAY_OPERATIONS.product_devolution_inventory) {
      setAvailableProducts(availableProductsForInventoryOperation);
    } else if (inventory_operation_type === DAY_OPERATIONS.end_shift_inventory) {
      setAvailableProducts(availableProductsForInventoryOperation);
      // setInitialShiftInventory([]);
      // setRestockInventories([inventoryOperationProducts]);
      // setFinalShiftInventory([]);
    } else {
      /* Do nothing */
    }

    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory
    || inventory_operation_type === DAY_OPERATIONS.end_shift_inventory
    || inventory_operation_type === DAY_OPERATIONS.restock_inventory
    ) {
      // Note: Product devolution cannot be started from another inventory operation.
      // Set current inventory operation movements for starting the next inventory operation.
      if (inventoryOperationToConsult.length > 0) {
        const { inventory_operation_descriptions  } = inventoryOperationToConsult[0];
        setInventoryOperationMovements(inventory_operation_descriptions);
      } else {
        if (inventoryDescriptionsTempReduxState !== null) {
          // Remove those products that are not longer available in the products list.
          /*
            Business rule:
              Products are not registered until the inventory operation is finilized.

            It implies:
              This means, if the user starts an inventory operation and the response contains new products, if the user moves to another screen and the inventory operation
              is keeping alive, the "amount" of product for those new products will be ignored if the user returns to continue the inventory operation and the device is offline.

              The reason of this is because this system takes as source of true the local or server database, not an state of the application (redux).
          */
          const productOfTheCurrentInventoryOperation: InventoryOperationDescriptionDTO[] = [...inventoryDescriptionsTempReduxState];
          const availableProductIds = new Set(availableProductsForInventoryOperation.map((product) => product.id_product));
          const filteredProductOfTheCurrentInventoryOperation = productOfTheCurrentInventoryOperation.filter((product) => availableProductIds.has(product.id_product));

          setInventoryOperationMovements([...filteredProductOfTheCurrentInventoryOperation]);
        }
      }
    }
  }

  // Handlers
  const handleGoBackOperationDayMenu = async ():Promise<void> => { 
    if(inventory_operation_type !== DAY_OPERATIONS.consult_inventory) {
      dispatch(setTemporalInventoryOperationDescription(inventoryOperationMovements));
    }

    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
      // TODO: If start shift inventory will be cancelable, then action needs a refactor to prevent send the user to the route selection screen when there is already and workday started.
      router.replace('/routeSelectionLayout');
    } else {
      router.replace('/routeOperationMenuLayout'); 
    }
  }

  const handleAcceptInventoryOperation = ():void => {
    let askToUserIfAgreeWithInventory: boolean = false;

    if (
      // inventory_operation_type === DAY_OPERATIONS.start_shift_inventory || 
      inventory_operation_type === DAY_OPERATIONS.end_shift_inventory) {
      if (getTotalAmountFromCashInventory(cashInventory) === 0 || !determineIfExistsOperationDescriptionMovement(inventoryOperationMovements)) askToUserIfAgreeWithInventory = true;
      else askToUserIfAgreeWithInventory = false;
    } else {
      if (!determineIfExistsOperationDescriptionMovement(inventoryOperationMovements)) askToUserIfAgreeWithInventory = true
    }

    if(askToUserIfAgreeWithInventory) {
      setShowDialog(true);
    } else {
      if(inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) setShowWaitingScreen(true);
      handleConfirmInventoryOperation();
    }
  }

  const handleCancelInventoryOperationProcess = ():void => { setShowDialog(false); };

  const handleConfirmInventoryOperation = async (): Promise<void> => {      
    const inventoryOperationMovementWithoutZeroAmount = inventoryOperationMovements.filter((inv) => inv.amount > 0);
    const hasInternetConnection = await refreshNetworkState();
    let wasInventoryOperationSuccessful: boolean = false;

    setShowDialog(false);
        

    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory && !hasInternetConnection) {
      /*
        Business rule:
        The user has to have internet at moment of starting a new workday.

        It's when the user performs an start shift inventory when the workday itself is created, so to ensure that the 
        user is retrieving the last changes and to avoid problems with the synchronization process, the user needs to have internet connection at moment 
        of starting a new workday.
      */
      Toast.show({
        type: 'error',
        text1: 'Se necesita internet para hacer un inventario de inicio de ruta.',
        text2: 'Asegurate de tener conexión a internet o intenta usar datos.',
      });
      dispatch(setTemporalInventoryOperationDescription(inventoryOperationMovements));
      return;
    }

    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory || inventory_operation_type === DAY_OPERATIONS.restock_inventory) {
      if (inventoryOperationMovementWithoutZeroAmount.length === 0) { 
        Toast.show({
          type: 'error',
          text1: 'Error al registrar la operación de inventario.',
          text2: 'Debe haber al menos un producto para poder continuar.',
        });
        setIsInventoryAccepted(false);
        return;
      }
    }

    /* Avoiding re-executions */
    if (isInventoryAccepted === true) return;
    
    setIsInventoryAccepted(true);

    /*
      There are 4 types of inventory operations:
      - Start shift inventory: Unique in the day.
      - Re-stock inventory: It might be several ones.
      - Product devolution inventory: It might be several ones.
      - End shift inventory: Unique in the day.

      
    */
    // Use cases - queries
    const retrieveCurrentShiftInventoryQuery = di_container.resolve<RetrieveCurrentShiftInventoryQuery>(RetrieveCurrentShiftInventoryQuery);
    const retrieveWorkDayInformationQuery    = di_container.resolve<RetrieveCurrentWorkdayInformationQuery>(RetrieveCurrentWorkdayInformationQuery);
    const retrieveCurrentDayOperationsQuery  = di_container.resolve<RetrieveDayOperationQuery>(RetrieveDayOperationQuery);
    const listAllRegisterdStoresQuery        = di_container.resolve<ListAllRegisterdStoresQuery>(ListAllRegisterdStoresQuery);
    const listAllRegisteredProductsQuery     = di_container.resolve<ListAllRegisteredProductQuery>(ListAllRegisteredProductQuery);
      

    // Use cases - commands
    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
      if (route === null || routeDay === null) {
        Toast.show({
          type: 'error',
          text1: 'Error durante la creación de la operación de inventario.',
          text2: 'No se ha podido recuperar la información de la ruta o del día de ruta, por favor intente nuevamente.',
        });
        setIsInventoryAccepted(false);
        return;
      }

      if (userSessionReduxState === null) {
        Toast.show({
          type: 'error',
          text1: 'Error durante la creación de la operación de inventario.',
          text2: 'No se ha inicializado el día correctamente, por favor intente nuevamente.',
        });
        setIsInventoryAccepted(false);
        return;
      }
      
      Toast.show({
        type: 'info',
        text1: 'Registrando día de trabajo.',
        text2: 'Tomará un minuto.',
      });
      
      try {
        const startShiftDayUseCaseCommand = di_container.resolve<StartWorkDayUseCase>(StartWorkDayUseCase);
        await startShiftDayUseCaseCommand.execute(
            getTotalAmountFromCashInventory(cashInventory),
            userSessionReduxState.id_vendor,
            route,
            availableProducts,
            inventoryOperationMovementWithoutZeroAmount,
            routeDay
        )

        // Executing a synchronization process to register the start shift inventory
        // Note: In case of failure, the background process will eventually synchronize the records.
        
        // TODO: syncingRecordsWithCentralDatabase();
        const productInventoryResult             = await retrieveCurrentShiftInventoryQuery.execute()
        const workDayInformationResult           = await retrieveWorkDayInformationQuery.execute()
        const currentDayOperationsResult         = await retrieveCurrentDayOperationsQuery.execute()
        const allRegisterdStoresResult           = await listAllRegisterdStoresQuery.execute()
        const allRegisteredProductsResult        = await listAllRegisteredProductsQuery.execute()

        if (workDayInformationResult === null) {
          Toast.show({
            type: 'error',
            text1: 'Error durante la creación de la operación de inventario.',
            text2: 'No se ha podido recuperar la información de la ruta o del día de ruta, por favor intente nuevamente.',
          });
          return
        }
        // throw new Error("Assertion")
        dispatch(setProductInventory(productInventoryResult));
        dispatch(setWorkDayInformation(workDayInformationResult));
        dispatch(setDayOperations(currentDayOperationsResult));
        dispatch(setStores(allRegisterdStoresResult));
        dispatch(setProducts(allRegisteredProductsResult));

        Toast.show({
          type: 'success',
          text1: 'Se ha registrado el inventario inicial con exito.',
          text2: 'El proceso para registrar el inventario inicial ha sido completado exitosamente.',
        });
        wasInventoryOperationSuccessful = true;
        
        router.replace('/routeOperationMenuLayout');
      } catch (error) {
        console.log(error)
        Toast.show({
          type: 'error',
          text1: 'Ha habido un error durante el registro del inventario inicial.',
          text2: 'Ha sucedido un error durante el registro del inventario inicial, por favor intente nuevamente.',
        });
        
        const sqliteDatabaseService = container.resolve<LocalDatabaseService>(TOKENS.LocalDatabaseService);
        sqliteDatabaseService.cleanDatabase([EMBEDDED_TABLES.USER]);
        dispatch(clearProductInventory());
        dispatch(clearWorkDayInformation());
        dispatch(clearDayOperations());
        dispatch(clearStores());
        dispatch(clearProducts());

        router.replace(`/selectionInventoryOperationMethodLayout?inventory_operation_type=${inventory_operation_type}`);
      }

    } else if (inventory_operation_type === DAY_OPERATIONS.restock_inventory) {
      if (workDayInformation === null || userSessionReduxState === null) {
        Toast.show({
          type: 'error',
          text1: 'Ha ocurrido un error.',
          text2: 'Reinicia la aplicación e intenta nuevamente.',
        })
        return;
      }

      Toast.show({
        type: 'info',
        text1: 'Registrando re-stock.',
        text2: 'Tomará unos segundos.',
      });

      try {
        const registerRestockOfProductCommand = di_container.resolve<RegisterRestockOfProductUseCase>(RegisterRestockOfProductUseCase);
        await registerRestockOfProductCommand.execute(inventoryOperationMovementWithoutZeroAmount, availableProducts, workDayInformation, userSessionReduxState.id_vendor);
        
        const currentShiftInventory       = await retrieveCurrentShiftInventoryQuery.execute()
        const currentDayOperationsResult  = await retrieveCurrentDayOperationsQuery.execute()
        const allRegisteredProductsResult = await listAllRegisteredProductsQuery.execute()

        dispatch(setProductInventory(currentShiftInventory));
        dispatch(setDayOperations(currentDayOperationsResult));
        dispatch(setProducts(allRegisteredProductsResult))
        
        Toast.show({
          type: 'success',
          text1: 'Se ha registrado el restock exitosamente.',
          text2: 'Se ha actualizado el inventario actual.',
        });

        wasInventoryOperationSuccessful = true;

        router.replace('/routeOperationMenuLayout');
      } catch (error) {
        Toast.show({
          type: 'error',
          text1: 'Ha ocurrido un error, intente nuevamente.',
          text2: 'Intente la operación nuevamente.',
        });
        router.replace('/routeOperationMenuLayout');
      }
    } else if (inventory_operation_type === DAY_OPERATIONS.product_devolution_inventory) {
      if (workDayInformation === null || userSessionReduxState === null) {
        Toast.show({
          type: 'error',
          text1: 'Ha ocurrido un error.',
          text2: 'Reinicia la aplicación e intenta nuevamente.',
        })
        return;
      }

      Toast.show({
        type: 'info',
        text1: 'Registrando merma de producto.',
        text2: 'Tomará unos segundos.',
      });

      try {
        const registerProductDevolutionCommand = di_container.resolve<RegisterProductDevolutionUseCase>(RegisterProductDevolutionUseCase);
        await registerProductDevolutionCommand.execute(
          inventoryOperationMovementWithoutZeroAmount,
          workDayInformation,
          userSessionReduxState.id_vendor
        );

        const currentShiftInventory       = await retrieveCurrentShiftInventoryQuery.execute()
        const currentDayOperationsResult  = await retrieveCurrentDayOperationsQuery.execute()

        dispatch(setProductInventory(currentShiftInventory));
        dispatch(setDayOperations(currentDayOperationsResult));

        Toast.show({
              type: 'success',
              text1: 'Se ha registrado la merma de producto exitosamente.',
              text2: '',
        });
        /*
          According with business rules and part of the final inventory process, after registering a product devolution, 
          the user registers the final shift inventory
        */
        if (await doesAnActiveOperationTypeExist(currentDayOperationsResult, DAY_OPERATIONS.end_shift_inventory)) {
          Toast.show({
            type: 'info',
            text1: 'Redirigiendo a menu principal.',
            text2: 'Se ha detectado que existe un inventario final activo.',
          });
          router.replace('/routeOperationMenuLayout');
        } else {
          wasInventoryOperationSuccessful = true;
          router.replace(`/selectionInventoryOperationMethodLayout?inventory_operation_type=${DAY_OPERATIONS.end_shift_inventory}`);
        }
      } catch (error) {
        Toast.show({
          type: 'error',
          text1: 'Ha ocurrido un error, intente nuevamente.',
          text2: 'Intente la operación nuevamente.',
        });
        router.replace('/routeOperationMenuLayout');
      }          
    } else if (inventory_operation_type === DAY_OPERATIONS.end_shift_inventory) {
      if (workDayInformation === null || userSessionReduxState === null) {
        Toast.show({
          type: 'error',
          text1: 'Ha ocurrido un error.',
          text2: 'Reinicia la aplicación e intenta nuevamente.',
        })
        return;
      }

      Toast.show({
        type: 'info',
        text1: 'Registrando inventario final.',
        text2: 'Registrando información necesaria para cerrar el inventario final y terminar el dia correctamente.',
      });

      try {
        const registerEndShiftInventoryCommand = di_container.resolve<RegisterFinalShiftInventoryUseCase>(RegisterFinalShiftInventoryUseCase);
        await registerEndShiftInventoryCommand.execute(
          getTotalAmountFromCashInventory(cashInventory),
          inventoryOperationMovementWithoutZeroAmount,
          workDayInformation,
          userSessionReduxState.id_vendor,
        );

        const currentShiftInventory       = await retrieveCurrentShiftInventoryQuery.execute()
        const currentDayOperationsResult  = await retrieveCurrentDayOperationsQuery.execute()
        const currentWorkdayInformation   = await retrieveWorkDayInformationQuery.execute()

        if (currentWorkdayInformation === null) {
          Toast.show({
            type: 'error',
            text1: 'Ha ocurrido un error.',
            text2: 'Reinicia la aplicación para finalizar el día de trabajo.',
          })
          return;
        }

        dispatch(setProductInventory(currentShiftInventory));
        dispatch(setDayOperations(currentDayOperationsResult));
        dispatch(setWorkDayInformation(currentWorkdayInformation));

        Toast.show({
              type: 'success',
              text1: 'Se ha registrado el inventario final exitosamente.',
              text2: '',
        });
        wasInventoryOperationSuccessful = true;

        router.replace('/routeOperationMenuLayout');
      } catch (error) {
        Toast.show({
          type: 'error',
          text1: 'Ha ocurrido un error, intente nuevamente.',
          text2: 'Intente la operación nuevamente.',
        });
      }
        
    } else {
      /* Do nothing */
    }

    dispatch(clearTemporalInventoryOperationDescription());

    // Syncing with central database
    if (userSessionReduxState !== null && wasInventoryOperationSuccessful && await refreshNetworkState()) {
      const syncingService = di_container.resolve<DataReplicationService>(DataReplicationService);
      syncingService.executeReplicationSession();
    }
  }

  const handlerOnVendorCancelation = () => {
    if (inventory_operation_type !== DAY_OPERATIONS.consult_inventory) {
      dispatch(clearTemporalInventoryOperationDescription()); 
    }
    if (inventory_operation_type === DAY_OPERATIONS.start_shift_inventory) {
      /*
        According with the workflow, if the vendor is making the start shift inventory, if he decides to
        cancel the operation, he has to return to the route selection screen and make the process again.
      */
      router.replace('/routeSelectionLayout');
    } else {
      // That means the route vendor is canceling an inventory operation during the day.
      router.replace('/routeOperationMenuLayout');
    }
  }

  const handleStartInventoryOperationFromThisOperation = async () => {
    if (inventoryOperationToConsult !== null) {
      const { id_inventory_operation } = inventoryOperationToConsult;
      const determineNextOperationToStart = di_container.resolve<DetermineTypeOperationForStartingFromAnotherTypeOperationUseCase>(DetermineTypeOperationForStartingFromAnotherTypeOperationUseCase);
      const listAllInventoryOperationsQuery = di_container.resolve<ListAllInventoryOperationsQuery>(ListAllInventoryOperationsQuery);
      const typeOfOperationToStart: DAY_OPERATIONS = await determineNextOperationToStart.execute()

      if (typeOfOperationToStart === DAY_OPERATIONS.end_shift_inventory) {
        const inventoryOperations = await listAllInventoryOperationsQuery.execute()

        const isfinalInventory = inventoryOperations.some((invOp) => {
          const { id_inventory_operation_type, state } = invOp;

          if (id_inventory_operation_type === DAY_OPERATIONS.end_shift_inventory && state === 1) {
            return true;
          }
        });

        if (isfinalInventory) {
          Toast.show({
            type: 'error',
            text1: 'No se puede iniciar el inventario final.',
            text2: 'Ya existe un inventario final registrado para este día, por lo tanto no se puede iniciar otro.',
          });
          return;
        }
      }

      router.replace(`/selectionInventoryOperationMethodLayout?inventory_operation_type=${typeOfOperationToStart}&id_inventory_operation=${id_inventory_operation}`);
    }
  }

  const handleInventoryOperationCancelationProcess = (): void => { setShowDialog(true); }

  const handleInventoryOperationCancelationConfirmation = async (): Promise<void> => {
    setShowDialog(false);
    const cancelInventoryOperationUseCase = container.resolve<CancelInventoryOperationUseCase>(CancelInventoryOperationUseCase); 
    const retrieveCurrentShiftInventoryQuery = di_container.resolve<RetrieveCurrentShiftInventoryQuery>(RetrieveCurrentShiftInventoryQuery);
    const retrieveCurrentDayOperationsQuery  = di_container.resolve<RetrieveDayOperationQuery>(RetrieveDayOperationQuery);
    const determineIfInventoryIsCancelableUseCase  = di_container.resolve<DetermineIfInventoryOperationCancelableUseCase>(DetermineIfInventoryOperationCancelableUseCase);
    
    try {
      await cancelInventoryOperationUseCase.execute(id_inventory_operation!);
      setIsInventoryCancelable(await determineIfInventoryIsCancelableUseCase.execute(id_inventory_operation!));
      dispatch(setProductInventory(await retrieveCurrentShiftInventoryQuery.execute()));
      dispatch(setDayOperations(await retrieveCurrentDayOperationsQuery.execute()));
      Toast.show({
        type: 'success',
        text1: 'Operación de inventario cancelada con éxito.',
        text2: 'La operación de inventario ha sido cancelada correctamente.',
      });

      // Syncing with central database
      if (userSessionReduxState !== null && await refreshNetworkState()) {
        const syncingService = di_container.resolve<DataReplicationService>(DataReplicationService);
        syncingService.executeReplicationSession();
      }

      router.push(`/inventoryOperationLayout?inventory_operation_type=${DAY_OPERATIONS.consult_inventory}&id_inventory_operation=${id_inventory_operation}`);      
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Error al cancelar la operación de inventario.',
        text2: 'Intente nuevamente.',
      });
      return;
    }
  }

  const handleCancelInventoryOperationCancelationProcess = (): void => { setShowDialog(false); }  

  return (
    <SafeAreaView style={tw`flex-1`}>
      <KeyboardAvoidingView 
        style={tw`flex-1`} 
        behavior='padding' 
        keyboardVerticalOffset={30}
        >
        { showWaitingScreen ?
          <View style={tw`flex flex-col h-full w-full justify-center items-center items-center`}>
            <View style={tw`flex flex-col h-full w-11/12 justify-center items-center items-center`}>
              <Text style={tw`text-center text-black text-xl`}>Comenzando día de trabajo.</Text>
              <Text style={tw`text-center text-black text-sm`}>(Esto puede tomar un minuto)</Text>
              <ActivityIndicator size={'large'} />
              <Text style={tw`text-center text-black text-lg font-bold italic`}>Cuida no desconectar el dispositvio de la red de internet.</Text>
            </View>
          </View>
          :
          <ScrollView style={tw`w-full flex flex-col`}>
            <ActionDialog
              visible={showDialog}
              onAcceptDialog={
                inventory_operation_type === DAY_OPERATIONS.consult_inventory ?
                handleInventoryOperationCancelationConfirmation :
                handleConfirmInventoryOperation
              }
              onDeclinedialog={
                inventory_operation_type === DAY_OPERATIONS.consult_inventory ? 
                handleCancelInventoryOperationCancelationProcess :
                handleCancelInventoryOperationProcess
                }>
                <View style={tw`w-11/12 flex flex-col`}>
                  <Text style={tw`text-center text-black text-xl`}>¿Estas seguró de continuar?</Text>
                  <Text style={tw`my-2 text-center text-black text-xl font-bold`}>
                    { getTextForConfirmationDialog(inventory_operation_type as DAY_OPERATIONS) }
                  </Text>
                </View>
            </ActionDialog>

            <View style={tw`mt-3 w-full flex basis-1/6`}>
              {/* Go back it's considered as canceling the inventory operation */}
              <RouteHeader onGoBack={handleGoBackOperationDayMenu}/> 
            </View>

            {/* Inventory operation section. */}
            <View style={tw`mt-3 w-full flex flex-row items-center justify-center`}>
              <View style={tw`basis-2/3 flex flex-col items-center justify-center`}>
                <Text style={
                  inventory_operation_type === DAY_OPERATIONS.consult_inventory ?
                  tw`text-center text-black text-xl` :
                  tw`text-center text-black text-2xl`}>
                  { getTitleDayOperation(inventory_operation_type, inventoryOperationToConsult) }
                </Text>
              { inventoryOperationToConsult !== null && determineComponentForInventoryCancelation(inventoryOperationToConsult)}
              </View>
              { (isInventoryCancelable && inventory_operation_type === DAY_OPERATIONS.consult_inventory) &&
                <Pressable
                  style={tw`bg-red-500 py-6 px-6 rounded-full ml-3`}
                  onPress={handleInventoryOperationCancelationProcess}>
                  <Icon
                    name={'trash'}
                    style={tw`absolute inset-0 top-3 text-base text-center`} color="#fff" />
                </Pressable>
              }
            </View>

            {/* Components for when the user is consulting an inventory operation. */}
            { inventory_operation_type === DAY_OPERATIONS.consult_inventory &&
              <>
                { inventoryOperationToConsult === null ?
                <Text style={tw`mt-3 text-lg text-center `}>Consultando información, puede demorar un par de segundos.</Text> :
                <View style={tw`flex basis-auto w-full mt-3`}>
                  <TableInventoryVisualization 
                    availableProducts               = {availableProducts}
                    suggestedInventory              = {suggestedInventory}
                    initialInventory                = {initialShiftInventory}
                    restockInventories              = {restockInventories}
                    devolutionInventory             = {inventoryOperationToConsult.id_inventory_operation_type === DAY_OPERATIONS.end_shift_inventory ? [] : devolutionInventory}
                    soldOperations                  = {productSoldTransactions}
                    repositionsOperations           = {productRepositionTransactions}
                    samplesOperations               = {productSampleTransactions}
                    returnedInventory               = {finalShiftInventory}
                    inventoryWithdrawal             = {inventoryWithdrawal}
                    inventoryOutflow                = {inventoryOutflow}
                    finalOperation                  = {finalOperation}
                    issueInventory                  = {issueInventory}
                    />
                    { (inventoryOperationToConsult.id_inventory_operation_type === DAY_OPERATIONS.end_shift_inventory && inventoryOperationToConsult.state === 1) &&
                    <View style={tw`flex basis-auto w-full mt-3`}>
                      <Text style={tw`w-full text-center text-black text-2xl`}>
                        Inventario de devoluciones
                      </Text>
                      <TableProductDevolutionInventoryOperationVisualization
                        availableProducts={availableProducts}
                        devolutionInventory={devolutionInventory}
                        routeTransactionOperations={productDevolutionTransactions}
                      />
                      <Text style={tw`w-full text-center text-black text-2xl`}>
                        Devuelto por tienda
                      </Text>
                      <TableRouteTransactionProductVisualization
                          availableProducts               = {availableProducts}
                          stores                          = {storesToConsult}
                          routeTransactions               = {routeTransactions}
                          idInventoryOperationTypeToShow  = { DAY_OPERATIONS.product_devolution }
                          calculateTotalOfProduct         = {true}
                          dayOperations                   = {orderedStoreForPrinting}/>
                      <Text style={tw`w-full text-center text-black text-2xl`}>
                        Reposición de producto por tienda
                      </Text>
                      <TableRouteTransactionProductVisualization
                          availableProducts               = {availableProducts}
                          stores                          = {storesToConsult}
                          routeTransactions               = {routeTransactions}
                          idInventoryOperationTypeToShow  = { DAY_OPERATIONS.product_reposition }
                          calculateTotalOfProduct         = {true}
                          dayOperations                   = {orderedStoreForPrinting} />
                      <Text style={tw`w-full text-center text-black text-2xl`}>
                        Cortesia de producto por tienda
                      </Text>
                      <TableRouteTransactionProductVisualization
                          availableProducts               = {availableProducts}
                          stores                          = {storesToConsult}
                          routeTransactions               = {routeTransactions}
                          idInventoryOperationTypeToShow  = { DAY_OPERATIONS.sample }
                          calculateTotalOfProduct         = {true}
                          dayOperations                   = {orderedStoreForPrinting} />
                      <Text style={tw`w-full text-center text-black text-2xl`}>
                        Producto vendido por tienda
                      </Text>
                        <TableRouteTransactionProductVisualization
                          availableProducts               = {availableProducts}
                          stores                          = {storesToConsult}
                          routeTransactions               = {routeTransactions}
                          idInventoryOperationTypeToShow  = { DAY_OPERATIONS.sales }
                          calculateTotalOfProduct         = {true}
                          dayOperations                   = {orderedStoreForPrinting} />
                    </View>
                  }
                </View>
                }
              </>
            }

            {/* Components when the user is making an inventory operation. */}
            { inventory_operation_type !== DAY_OPERATIONS.consult_inventory && inventory_operation_method !== undefined &&
              <View style={tw`flex basis-auto w-full mt-3`}>
                { inventory_operation_method === '1' ?
                  <TableInventoryOperations
                      availableProducts={availableProducts}
                      productWithPrices={productClassMap}
                      suggestedInventory={suggestedInventory}
                      currentInventory={currentShiftInventory}
                      movementsOfOperation={inventoryOperationMovements}
                      setInventoryOperation={setInventoryOperationMovements}
                      id_type_of_operation={inventory_operation_type} />
                  :
                  <CopyAndPasteInventoryOperation 
                    availableProducts={availableProducts}
                    productWithPrices={productClassMap}
                    movementsOfOperation={inventoryOperationMovements}
                    setInventoryOperation={setInventoryOperationMovements}
                  />
                }
              </View>
            }
            {/* Cash reception section. */}
            {((
            // inventory_operation_type === DAY_OPERATIONS.start_shift_inventory || 
            inventory_operation_type === DAY_OPERATIONS.end_shift_inventory)) &&
              <View style={tw`flex basis-auto w-full mt-3`}>
                <Text style={tw`w-full text-center text-black text-2xl`}>
                  {/* {inventory_operation_type === DAY_OPERATIONS.start_shift_inventory && 'Fondo'} */}
                  {inventory_operation_type === DAY_OPERATIONS.end_shift_inventory && 'Dinero de venta (efectivo)'}
                </Text>
                <TableCashReception
                  cashInventoryOperation={cashInventory}
                  setCashInventoryOperation={setCashInventory}/>
                <Text style={tw`w-full text-center text-black text-xl mt-2`}>
                  Total: { formatNumberAsAccountingCurrency(
                    cashInventory.reduce((accumulator, denomination) => { return accumulator + denomination.amount! * denomination.value;},0))}
                  </Text>
              </View>
            }
            {/* Total amount of petty cash */}
            { inventory_operation_type === DAY_OPERATIONS.consult_inventory && inventoryOperationToConsult !== null && workDayInformation !== null &&
              <View style={tw`w-11/12 ml-3 flex flex-col basis-auto mt-3`}>
                <Text style={tw`text-black text-lg text-center`}>
                  { determineTextOfCashInventoryVisualization(inventoryOperationToConsult, workDayInformation) }
                </Text>
              </View>
            }
            {/* User actions */}
            <View style={tw`flex basis-1/6 mt-3`}>
              <VendorConfirmation
                onConfirm={inventory_operation_type === DAY_OPERATIONS.consult_inventory ?
                  handleStartInventoryOperationFromThisOperation : 
                  handleAcceptInventoryOperation 
                }
                onCancel={inventory_operation_type === DAY_OPERATIONS.consult_inventory ? 
                  handleGoBackOperationDayMenu : 
                  handlerOnVendorCancelation 
                }
                message={'Escribiendo mi numero de telefono y marcando el cuadro de texto acepto tomar estos productos.'}
                confirmMessageButton={inventory_operation_type === DAY_OPERATIONS.consult_inventory ? 'Comenzar operación apartir de esta' : 'Aceptar'}
                cancelMessageButton={inventory_operation_type === DAY_OPERATIONS.consult_inventory ? 'Volver al menú' : 'Cancelar'}
                requiredValidation={
                  false
                  //isOperation
                  }/>
            </View>
            <View style={tw`flex basis-1/6`} />
          </ScrollView>
        }
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default inventoryOperationLayout;