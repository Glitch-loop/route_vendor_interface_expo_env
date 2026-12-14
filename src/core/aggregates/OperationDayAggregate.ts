// Entities
import { DayOperation } from "@/src/core/entities/DayOperation";

// Enums
import { DAY_OPERATIONS } from "@/src/core/enums/DayOperations";

export class OperationDayAggregate {
  private dayOperations: DayOperation[] | null;
  private initialDayOperations: DayOperation[] | null;

  constructor(dayOperations: DayOperation[] | null) {
    if (dayOperations === null) {
      this.dayOperations = null;
      this.initialDayOperations = null;
    } else {
      this.dayOperations = [ ...dayOperations ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      this.initialDayOperations = [ ...dayOperations ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    }
  }

  registerAttendTodaysClient(
    idDayOperation: string, 
    idClient: string, 
    idRouteDay: string, 
    createdAt: Date,
    latitude: string|undefined, 
    longitude: string|undefined,
  ): void {
    /*
      Business rule for route client attention:
        - This operation day is used to register all the clients the user must visit. These clients althogheter compose the route day.
        
        - At moment of recording this in the day operation list, the aggregate takes as fact that the day operations comes in the correct
        order for being attended.
    */
    if (!this.dayOperations) this.dayOperations = [];

    const newDayOperation = new DayOperation(
      idDayOperation,
      idClient,
      idRouteDay,
      DAY_OPERATIONS.route_client_attention,
      createdAt,
      null,
      undefined,
      undefined
    );

    this.dayOperations.push(newDayOperation);
  }

  registerVisitToClient(idDayOperation: string, idClient: string, idRouteDay: string, createdAt: Date, id_day_operation_dependent: string, latitude?: string, longitude?: string): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idClient,
      idRouteDay,
      DAY_OPERATIONS.client_visited,
      createdAt,
      id_day_operation_dependent,
      latitude,
      longitude
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }
  
  registerClientAttentionOutOfRoute(idDayOperation: string, idClient: string, idRouteDay: string, createdAt: Date, latitude?: string, longitude?: string): void {
    /*
      Business rule:
      About "Client attention out-of-route" operation:
        - This type of operations is registered when the route vendor attends a client that is not part of his route for the day.
        - Since this is a registration for attending an out-of-route client, the way of how this is added to the day operation list
        is by pushing next to the current operation.
    */
    const newDayOperation = new DayOperation(
      idDayOperation,
      idClient,
      idRouteDay,
      DAY_OPERATIONS.attention_out_of_route,
      createdAt,
      null,
      latitude,
      longitude
    );

    this.verifyIdItemIsNotBeingRepeatedForClientOperations(idClient);
    this.insertOperationDayNextToCurrentOperation(newDayOperation);    
  }
    
  registerCreateNewClient(
    idDayOperation: string, 
    idClient: string, 
    idRouteDay: string, 
    idTransaction: string,
    createdAt: Date, 
    latitude: string | undefined, 
    longitude: string | undefined
  ): void {
    /*
      Business rule:
      About "Create new client" operation:
        - This operations is registered when the route vendor confirms a client.
        - The way of how this is added to the day operation list is by pushing next to the current operation.
    */

    const newDayOperation = new DayOperation(
      idDayOperation,
      idClient, // Id client (location) is set as id_item because it's the central entity of the operation.
      idRouteDay,
      DAY_OPERATIONS.new_client_registration,
      createdAt,
      idTransaction, // Id transaction is set as id_dependency_operation because this operation dependes on create a selling.
      latitude,
      longitude
    );
    

    /*
      Note (07/14/26)

      A prospect of client can be confirmed as client in two scenerios:
        1. This is part of the current route.
        2. As an attention out of route.

      The concern is that so far a client might only have 1 client operation,
      in this sense, it was impossible to attend a client as a selling out of route.
      
      So, this was the reason why for this particular case the "validation" for
      guarantee the uniqueness of client operation is disabled.
      
      this.verifyIdItemIsNotBeingRepeatedForClientOperations(idClient);
    */

    /*
      Note (07/15/26) - PATCH

      According with the design of DayOperation, the field id_dependency should reference to another id_dependency,
      not an "item" such like a transaction.

      Due to dealines it's that for this particular case, id_dependency refers to another item (not a day operation),
      to avoid bugs, mappers knows about this, transforming gracefully taking acccount this case.
    */

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }

  registerProspectClient(idDayOperation: string, idClient: string, idRouteDay: string, createdAt: Date, latitude?: string, longitude?: string): void {
    /*
      Business rule:
      About "Create new client" operation:
        - This operations is registered when the route vendor gets a prospect of client.
        - The way of how this is added to the day operation list is by pushing next to the current operation.
    */

    const newDayOperation = new DayOperation(
      idDayOperation,
      idClient,
      idRouteDay,
      DAY_OPERATIONS.prospect_registration,
      createdAt,
      null,
      latitude,
      longitude
    );
    
    this.verifyIdItemIsNotBeingRepeatedForClientOperations(idClient);
    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }
  
  registerAttendClientPetition(): void { 
    /*TODO: First, Implement the manager application before this*/
  }
    
  registerRouteTransaction(idDayOperation: string, idRouteTransaction: string, idRouteDay: string, createdAt: Date, idDayOperationDependent: string, latitude?: string, longitude?: string): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idRouteTransaction,
      idRouteDay,
      DAY_OPERATIONS.route_transaction,
      createdAt,
      idDayOperationDependent, // This is the id of the day operation that represents a store or client on which is going to be registered the route transaction.
      latitude,
      longitude
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }
    
  registerCancelRouteTransaction(idDayOperation: string, idRouteTransaction: string, idRouteDay: string, createdAt: Date): void { 
    const newDayOperation = new DayOperation(
      idDayOperation,
      idRouteTransaction,
      idRouteDay,
      DAY_OPERATIONS.cancel_route_transaction,
      createdAt,
      null,
      undefined,
      undefined
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }
    
  registerStartShiftInventory(idDayOperation: string, idInventoryOperation: string, idRouteDay: string, createdAt: Date): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idInventoryOperation,
      idRouteDay,
      DAY_OPERATIONS.start_shift_inventory,
      createdAt,
      null,
      undefined,
      undefined
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }

  registerRestockInventory(idDayOperation: string, idInventoryOperation: string, idRouteDay: string, createdAt: Date): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idInventoryOperation,
      idRouteDay,
      DAY_OPERATIONS.restock_inventory,
      createdAt,
      null,
      undefined,
      undefined
   );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }

  registerProductDevolutionInventory(idDayOperation: string, idInventoryOperation: string, idRouteDay: string, createdAt: Date): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idInventoryOperation,
      idRouteDay,
      DAY_OPERATIONS.product_devolution_inventory,
      createdAt,
      null,
      undefined,
      undefined
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }

  registerEndShiftInventory(idDayOperation: string, idInventoryOperation: string, idRouteDay: string, createdAt: Date): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idInventoryOperation,
      idRouteDay,
      DAY_OPERATIONS.end_shift_inventory,
      createdAt,
      null,
      undefined,
      undefined
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }

  registerConsultInventory(idDayOperation: string, idInventoryOperation: string, idRouteDay: string, createdAt: Date): void {
    const newDayOperation = new DayOperation(
      idDayOperation,
      idInventoryOperation,
      idRouteDay,
      DAY_OPERATIONS.consult_inventory,
      createdAt,
      null,
      undefined,
      undefined
    );

    this.insertOperationDayNextToCurrentOperation(newDayOperation);
  }
    
    registerCancelInventoryOperation(idDayOperation: string, idInventoryOperation: string, idRouteDay: string, createdAt: Date): void { 
        const newDayOperation = new DayOperation(
            idDayOperation,
            idInventoryOperation,
            idRouteDay,
            DAY_OPERATIONS.cancel_inventory_operation,
            createdAt,
            null,
            undefined,
            undefined
        );

        this.insertOperationDayNextToCurrentOperation(newDayOperation);   
    }

    getDayOperations(): DayOperation[] | null {
        return this.dayOperations;
    }

    getNewDayOperations(): DayOperation[] | null {
        if (this.dayOperations === null && this.initialDayOperations === null) {
            return null;
        } else {
            return this.dayOperations!.filter(dayOperation => {
                if (this.initialDayOperations === null) return true;
                return !this.initialDayOperations.find(initialOp => initialOp.id_day_operation === dayOperation.id_day_operation);
            });
        }

    }

    determineCurrentOperation(): DayOperation | null {
        const indexCurrentOperation:number = this.determineIndexCurrentOperation();

        if (indexCurrentOperation === -1 || this.dayOperations === null) return null;

        return this.dayOperations[indexCurrentOperation];
    }

    private insertOperationDayNextToCurrentOperation(newDayOperation: DayOperation): void {
        if (!this.dayOperations) {
            // That means there is no current operation, so we just add the new one.
            this.dayOperations = [];
            this.dayOperations.push(newDayOperation);
        } else {
            // There is at least one operation registered, so we need to insert the new operation next to the current one.
            const indexCurrentOperation:number = this.determineIndexCurrentOperation();
            
            if (indexCurrentOperation === -1 || indexCurrentOperation === 0) {
                this.dayOperations.unshift(newDayOperation);
            } else {
                this.dayOperations.splice(indexCurrentOperation + 1, 0, newDayOperation);
            }
        }
    }

    private determineIndexCurrentOperation(): number {
        /*
            Business rule:
                - The unique operation days that can be considered as "current operation" are:
                    - ROUTE_CLIENT_ATTENTION
                - "ROUTE_CLIENT_ATTENTION" refers to the clients that are part of the route for the day.
                - The statement on which we can identify the current operation is:
                    - Day operation with type "ROUTE_CLIENT_ATTENTION".
                    - First "ROUTE_CLIENT_ATTENTION" with no dependent operations.
        */
        let indexCurrentOperationDay:number = -1

        if (!this.dayOperations) { indexCurrentOperationDay = -1; } // No operations registered. 
        else {
            const dayOperationOrdered = this.dayOperations.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

            // Build a map of dependent operations: key = id_day_operation (the operation being depended on), value = array of operations that depend on it
            const dependentOperations: Map<string, string[]> = new Map<string, string[]>();
            
            for (const dayOperation of dayOperationOrdered) {
                if (dayOperation.id_dependency !== null && dayOperation.id_dependency !== '') {
                    // This operation depends on another operation
                    const dependents = dependentOperations.get(dayOperation.id_dependency) || [];
                    dependents.push(dayOperation.id_day_operation); // It has the id of the store....
                    dependentOperations.set(dayOperation.id_dependency, dependents);
                }
            }

            // Traverse day operations to determine which "ROUTE_CLIENT_ATTENTION" operation is the current one.
            for (let i = 0; i < dayOperationOrdered.length; i++) {
                const dayOperation: DayOperation = dayOperationOrdered[i];
                const { id_item, id_day_operation } = dayOperation;
                
                if (dayOperation.operation_type === DAY_OPERATIONS.route_client_attention) {
                    // Check if there are any operations that depend on this operation.
                    if (!dependentOperations.has(id_day_operation)) {
                        // No dependent operations, so this is the current operation.
                        indexCurrentOperationDay = i;
                        break;
                    }
                }
            }

            // If after traversing all day operations, no current operation is found, that means the last operation is the current one.
            if (indexCurrentOperationDay === -1) {
                if (dayOperationOrdered.length > 0) indexCurrentOperationDay = dayOperationOrdered.length - 1;
                else indexCurrentOperationDay = 0;
            }
        }

        return indexCurrentOperationDay;
    }

  private verifyIdItemIsNotBeingRepeatedForClientOperations(idItem: string): void {
    if (this.dayOperations === null) {
      throw new Error("There are no operations registered for the day. So the operation cannot be registered.");
    } else {
      const isclientAttention = this.dayOperations.some((dayOp) => {
        const { id_item, operation_type} = dayOp;
        return idItem === id_item && operation_type === DAY_OPERATIONS.route_client_attention;
      });
      const isAttendClientPetition = this.dayOperations.some((dayOp) => {
        const { id_item, operation_type} = dayOp;
        return idItem === id_item && operation_type === DAY_OPERATIONS.attend_client_petition
      });
      const isNewClientRegistration = this.dayOperations.some((dayOp) => {
        const { id_item, operation_type} = dayOp;
        return idItem === id_item && operation_type === DAY_OPERATIONS.new_client_registration;
      });
      const isClientRegisteredAsAttentionOutOfRoute = this.dayOperations.some((dayOp) => {
        const { id_item, operation_type} = dayOp;
        return idItem === id_item && operation_type === DAY_OPERATIONS.attention_out_of_route;
      });

      if (isclientAttention) throw new Error("The client you try to register is part of today's route.");
      else if (isAttendClientPetition) throw new Error("The client you try to register was registered as attend client petition.");
      else if (isNewClientRegistration) throw new Error("The client you try to register was registered as new client registration.");
      else if (isClientRegisteredAsAttentionOutOfRoute) throw new Error("The client you try to register was already registered as attended out-of-route.");
    }
  }
}